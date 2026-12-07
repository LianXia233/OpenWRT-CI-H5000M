#!/bin/bash
# SPDX-License-Identifier: MIT
# Copyright (C) 2026 VIKINGYFY

# ===== 无线出厂默认值（Config/WIFI-DEFAULT.txt）=====
# 优先级：工作流显式传入的 WRT_* 环境变量 > 本配置文件 > 脚本内置兜底。
# 加密方式 / 国家码 / 频宽这三项没有任何工作流入参，本文件是它们唯一的来源。
fail() {
	echo "::error::$*"
	exit 1
}

warn() {
	echo "::warning::$*"
}

# 允许出现在 WIFI-DEFAULT.txt 里的键（白名单，避免配置文件注入任意变量）
DEFAULTS_KEYS="WRT_SSID WRT_WORD WIFI_ENCRYPTION WIFI_COUNTRY WIFI_2G_WIDTH WIFI_5G_WIDTH WIFI_2G_MODE WIFI_5G_MODE"

# 严格解析 KEY=VALUE：支持引号包裹、未加引号时「空白 + #」起注释；
# 语法错误直接带行号终止，而不是像裸 `source` 那样静默截断后以空值注入。
load_defaults() {
	local file="$1" line lineno=0 key value rest
	while IFS= read -r line || [ -n "$line" ]; do
		lineno=$((lineno + 1))
		line="${line%$'\r'}"
		line="${line#"${line%%[![:space:]]*}"}"
		case "$line" in
			'' | '#'*) continue ;;
			[A-Za-z_]*=*) ;;
			*) fail "$file:$lineno 语法错误（期望 KEY=VALUE）：$line" ;;
		esac
		key="${line%%=*}"
		case "$key" in
			*[!A-Za-z0-9_]*) fail "$file:$lineno 非法键名：$key" ;;
		esac
		rest="${line#*=}"
		rest="${rest#"${rest%%[![:space:]]*}"}"
		case "$rest" in
			'"'*) value="${rest#\"}"; value="${value%%\"*}" ;;
			"'"*) value="${rest#\'}"; value="${value%%\'*}" ;;
			*)
				value="$(printf '%s' "$rest" | sed 's/[[:space:]][[:space:]]*#.*$//')"
				value="${value%"${value##*[![:space:]]}"}"
				;;
		esac
		case " $DEFAULTS_KEYS " in
			*" $key "*) ;;
			*)
				warn "$file:$lineno 忽略不在白名单内的键：$key"
				continue
				;;
		esac
		printf -v "$key" '%s' "$value"
	done < "$file"
}

SYSTEM_CFG="${GITHUB_WORKSPACE:-.}/Config/WIFI-DEFAULT.txt"

# 先快照调用方显式传入的环境变量：本文件会写同名的兜底值，
# 不快照的话工作流的 WRT_SSID / WRT_WORD 会被文件默认值盖掉。
declare -A ENV_OVERRIDES=()
for _k in $DEFAULTS_KEYS; do
	[ -n "${!_k:-}" ] && ENV_OVERRIDES["$_k"]="${!_k}"
done

if [ -f "$SYSTEM_CFG" ]; then
	load_defaults "$SYSTEM_CFG"
	echo "wifi defaults loaded: $SYSTEM_CFG"
else
	warn "未找到 $SYSTEM_CFG，回落脚本内置兜底值"
fi

for _k in "${!ENV_OVERRIDES[@]}"; do
	printf -v "$_k" '%s' "${ENV_OVERRIDES[$_k]}"
done
unset _k

WRT_SSID="${WRT_SSID:-OWRT}"
WRT_WORD="${WRT_WORD:-12345678}"
WIFI_ENCRYPTION="${WIFI_ENCRYPTION:-psk-mixed}"
WIFI_COUNTRY="${WIFI_COUNTRY:-CN}"
WIFI_2G_WIDTH="${WIFI_2G_WIDTH:-40}"
WIFI_5G_WIDTH="${WIFI_5G_WIDTH:-160}"
WIFI_2G_MODE="${WIFI_2G_MODE:-AX}"
WIFI_5G_MODE="${WIFI_5G_MODE:-AX}"

# 频宽 + 世代 -> htmode：AX（802.11ax）→ HE，BE（802.11be）→ EHT
case "$WIFI_2G_MODE" in
	BE) WIFI_2G_HTMODE="EHT${WIFI_2G_WIDTH}" ;;
	*)  WIFI_2G_HTMODE="HE${WIFI_2G_WIDTH}" ;;
esac
case "$WIFI_5G_MODE" in
	BE) WIFI_5G_HTMODE="EHT${WIFI_5G_WIDTH}" ;;
	*)  WIFI_5G_HTMODE="HE${WIFI_5G_WIDTH}" ;;
esac

# ===== 参数校验：非法值在编译期红掉，而不是产出一台连不上 Wi-Fi 的路由器 =====
validate_wireless() {
	local ssid_bytes key_len w m
	[ -n "$WRT_SSID" ] ||
		fail "Wi-Fi 名称为空：请检查 Config/WIFI-DEFAULT.txt 的 WRT_SSID 或工作流输入 WRT_SSID"

	ssid_bytes="$(printf '%s' "$WRT_SSID" | wc -c | tr -d '[:space:]')"
	[ "$ssid_bytes" -le 32 ] ||
		fail "Wi-Fi 名称超过 32 字节（当前 ${ssid_bytes} 字节）：$WRT_SSID"
	printf '%s' "$WRT_SSID" | LC_ALL=C grep -q '[[:cntrl:]]' &&
		fail "Wi-Fi 名称含控制字符（换行 / 制表符等）：$WRT_SSID"

	# uci 配置与生成的 shell 片段都以单引号包裹取值，这两个字符无法安全转义
	case "$WRT_SSID" in *\'* | *\\*) fail "Wi-Fi 名称含不支持的字符（' 或 \\）：$WRT_SSID" ;; esac
	case "$WRT_WORD" in *\'* | *\\*) fail "Wi-Fi 密码含不支持的字符（' 或 \\）" ;; esac

	if [ "$WIFI_ENCRYPTION" != "none" ]; then
		key_len="${#WRT_WORD}"
		[ "$key_len" -ge 8 ] && [ "$key_len" -le 63 ] ||
			fail "Wi-Fi 密码长度必须在 8–63 位之间（当前 ${key_len} 位）；仅加密方式为 none 时允许留空"
		printf '%s' "$WRT_WORD" | LC_ALL=C grep -qE '^[ -~]+$' ||
			fail "Wi-Fi 密码含非可打印 ASCII 字符（仅支持 0x20–0x7E）"
	fi

	printf '%s' "$WIFI_COUNTRY" | grep -qE '^[A-Z]{2}$' ||
		fail "国家 / 地区码必须是 2 位大写字母（当前：$WIFI_COUNTRY），例如 CN / US / JP"

	case "$WIFI_ENCRYPTION" in
		none | psk | psk2 | psk-mixed | sae | sae-mixed | \
		psk+ccmp | psk2+ccmp | psk-mixed+ccmp | sae+ccmp | sae-mixed+ccmp | \
		psk+tkip | psk2+tkip | psk-mixed+tkip) ;;
		*) fail "不支持的加密方式：$WIFI_ENCRYPTION（可选 none / psk / psk2 / psk-mixed / sae / sae-mixed 及其 +ccmp / +tkip 变体）" ;;
	esac

	for w in "$WIFI_2G_WIDTH" "$WIFI_5G_WIDTH"; do
		case "$w" in
			20 | 40 | 80 | 160 | 320) ;;
			*) fail "不支持的频宽：$w（可选 20 / 40 / 80 / 160 / 320，单位 MHz）" ;;
		esac
	done
	for m in "$WIFI_2G_MODE" "$WIFI_5G_MODE"; do
		case "$m" in
			AX | BE) ;;
			*) fail "不支持的 Wi-Fi 版本：$m（可选 AX = 802.11ax / BE = 802.11be）" ;;
		esac
	done

	printf '%s' "$WRT_NAME" | grep -qE '^[A-Za-z0-9][A-Za-z0-9_-]*$' ||
		fail "主机名只能由字母、数字、下划线与连字符组成且不能以连字符开头（当前：$WRT_NAME）"
	printf '%s' "$WRT_IP" | grep -qE '^([0-9]{1,3}\.){3}[0-9]{1,3}$' ||
		fail "后台地址必须是 IPv4 点分十进制（当前：$WRT_IP）"
}

validate_wireless
echo "wifi params: ssid=$WRT_SSID country=$WIFI_COUNTRY encryption=$WIFI_ENCRYPTION 2g=$WIFI_2G_HTMODE 5g=$WIFI_5G_HTMODE"

#移除luci-app-attendedsysupgrade
sed -i "/attendedsysupgrade/d" $(find ./feeds/luci/collections/ -type f -name "Makefile")
#修改默认主题
sed -i "s/luci-theme-bootstrap/luci-theme-$WRT_THEME/g" $(find ./feeds/luci/collections/ -type f -name "Makefile")
#修改immortalwrt.lan关联IP
sed -i "s/192\.168\.[0-9]*\.[0-9]*/$WRT_IP/g" $(find ./feeds/luci/modules/luci-mod-system/ -type f -name "flash.js")
#添加编译日期标识
sed -i "s/(\(luciversion || ''\))/(\1) + (' \/ $WRT_MARK-$WRT_DATE')/g" $(find ./feeds/luci/modules/luci-mod-status/ -type f -name "10_system.js")

# ===== 无线默认值注入（三层）=====
# 历史问题：本脚本原先只用
#   sed -i "s/ssid='.*'/ssid='$WRT_SSID'/g"  mac80211.uc
#   sed -i "s/key='.*'/key='$WRT_WORD'/g"    mac80211.uc
# 注入 SSID / 密码，且完全没有国家码 / 加密方式 / 频宽。实际构建源
# VIKINGYFY/immortalwrt@owrt 已把 mac80211.uc 改成
#   set_section(name, 'wifi-iface', { ssid: ..., key: ... })
# 对象字面量写法，上述两条 sed **匹配不到**（实测 NO-OP），而 `sed -i` 匹配 0 处
# 仍返回 0，于是「编译全绿、固件里 SSID 是国家码 US 的上游默认值」。
# 现改为三层，缺一不可：
#   ① files/etc/config/router-tool      —— 上游原生 build-time preset 接口
#   ② files/etc/uci-defaults/99zz-...   —— 权威注入（首启执行，覆盖全部字段）
#   ③ 源码 sed（仅频宽，且逐条校验是否命中，不再静默失败）
# ② 是最终保障：preset 接口不覆盖 country / encryption，且 SSID 会被上游追加
# "-2.4G" / "-5.2G" 频段后缀，只有 uci-defaults 能得到 2.4G / 5G 同名 SSID。

WIFI_UC="./package/network/config/wifi-scripts/files/lib/wifi/mac80211.uc"
PRESET_SUPPORTED=0
LEGACY_UC=0

sed_verify() {
	local file="$1" expr="$2" desc="$3" before after
	before="$(cksum < "$file")"
	sed -i "$expr" "$file"
	after="$(cksum < "$file")"
	if [ "$before" = "$after" ]; then
		warn "无线源码注入未命中（$desc）：$expr —— 已由 uci-defaults 兜底"
	else
		echo "wifi sed hit: $desc"
	fi
}

# 旧式 set-wireless.sh（上游 mediatek/filogic 早已移除，保留兼容与告警）
WIFI_SH_LIST="$(find ./target/linux -type f -name '*set-wireless.sh' 2>/dev/null || true)"
if [ -n "$WIFI_SH_LIST" ]; then
	while IFS= read -r WIFI_SH; do
		[ -n "$WIFI_SH" ] || continue
		echo "legacy wireless script: $WIFI_SH"
		sed_verify "$WIFI_SH" "s/BASE_SSID='.*'/BASE_SSID='$WRT_SSID'/g" "SSID"
		sed_verify "$WIFI_SH" "s/BASE_WORD='.*'/BASE_WORD='$WRT_WORD'/g" "密码"
		sed_verify "$WIFI_SH" "s/encryption='.*'/encryption='$WIFI_ENCRYPTION'/g" "加密方式"
		sed_verify "$WIFI_SH" "s/country='.*'/country='$WIFI_COUNTRY'/g" "国家码"
		sed_verify "$WIFI_SH" "s/htmode='HT20'/htmode='$WIFI_2G_HTMODE'/g" "2.4G 频宽"
		sed_verify "$WIFI_SH" "s/htmode='VHT80'/htmode='$WIFI_5G_HTMODE'/g" "5G 频宽"
	done <<EOF
$WIFI_SH_LIST
EOF
else
	echo "no *set-wireless.sh found (upstream removed it); using mac80211.uc + uci-defaults"
fi

if [ -f "$WIFI_UC" ]; then
	grep -q "router-tool" "$WIFI_UC" && PRESET_SUPPORTED=1 &&
		echo "upstream provides /etc/config/router-tool preset interface"
	if grep -q "ssid='" "$WIFI_UC"; then
		LEGACY_UC=1
		echo "upstream mac80211.uc is legacy print() template; source-level injection enabled"
	else
		warn "上游 mac80211.uc 已改用对象字面量（无 ssid=' 模式），跳过源码级 SSID / 密码 / 加密 / 国家码注入；这些字段由 router-tool 与 uci-defaults 负责"
	fi
else
	warn "未找到 $WIFI_UC：无线源码级注入全部跳过，仅依赖 uci-defaults 兜底"
fi

# ---- ① 上游原生 build-time preset ----
# 上游读取：preset = cfg.get_all('/etc/config/router-tool')?.defaults
# 要求 section 名 defaults、类型 wireless，且同时给出 ssid 与 key，
# 否则整份 preset 被判为 null（校验失败会 warn 后丢弃）。
if [ "$PRESET_SUPPORTED" -eq 1 ]; then
	if [ "$WIFI_ENCRYPTION" = "none" ]; then
		warn "加密方式为 none：上游 preset 要求必须提供 key，已跳过 router-tool（由 uci-defaults 处理）"
	else
		mkdir -p ./files/etc/config
		{
			echo "# 由 Scripts/Settings.sh 构建期生成，勿手改"
			echo "# 上游 mac80211.uc 通过 cfg.get_all('/etc/config/router-tool').defaults 读取"
			echo "config wireless 'defaults'"
			printf "\toption ssid '%s'\n" "$WRT_SSID"
			printf "\toption key '%s'\n" "$WRT_WORD"
		} > ./files/etc/config/router-tool
		echo "router-tool preset written: ssid=$WRT_SSID"
	fi
fi

# ---- ② 权威注入：首启 uci-defaults ----
# 99zz 前缀确保排在其它 9x 脚本之后（例如目标板自带的 radio 修正脚本），
# 否则本脚本设好的 htmode 会被后来者覆盖。
WIFI_SEED_DIR="./files/etc/uci-defaults"
WIFI_SEED="$WIFI_SEED_DIR/99zz-wireless-defaults"
mkdir -p "$WIFI_SEED_DIR"
cat > "$WIFI_SEED" <<EOF
#!/bin/sh
# 出厂无线默认值：构建期由 Scripts/Settings.sh 生成，勿手改。
SSID='$WRT_SSID'
KEY='$WRT_WORD'
ENCRYPTION='$WIFI_ENCRYPTION'
COUNTRY='$WIFI_COUNTRY'
HT_2G='$WIFI_2G_HTMODE'
HT_5G='$WIFI_5G_HTMODE'
SIGNATURE="\$SSID|\$KEY|\$ENCRYPTION|\$COUNTRY|\$HT_2G|\$HT_5G"
MARKER='/etc/wireless-factory-defaults'

command -v uci >/dev/null 2>&1 || exit 0
uci -q show wireless >/dev/null 2>&1 || exit 0

# 幂等：默认值未变则不覆盖，保留用户在 LuCI 里的修改；
# 改了 Config/WIFI-DEFAULT.txt（签名变化）才重新种子。
if [ -f "\$MARKER" ] && [ "\$(cat "\$MARKER" 2>/dev/null)" = "\$SIGNATURE" ]; then
	exit 0
fi

# radio 级：国家码 + 频宽（只改真实存在的 wifi-device，避免造出幽灵 section）。
# 6GHz 跳过：地区管制与 320MHz 需单独规划，强行覆盖可能让 6G 射频起不来。
for sec in \$(uci -q show wireless 2>/dev/null | sed -n 's/^wireless\.\([^.=]*\)=wifi-device\$/\1/p'); do
	case "\$(uci -q get "wireless.\$sec.band")" in
		2g) uci -q set "wireless.\$sec.htmode=\$HT_2G" ;;
		5g) uci -q set "wireless.\$sec.htmode=\$HT_5G" ;;
		*) continue ;;
	esac
	uci -q set "wireless.\$sec.country=\$COUNTRY"
done

# iface 级：SSID / 加密 / 密码（仅 AP 模式，STA / mesh 不动）
for sec in \$(uci -q show wireless 2>/dev/null | sed -n 's/^wireless\.\([^.=]*\)=wifi-iface\$/\1/p'); do
	[ "\$(uci -q get "wireless.\$sec.mode")" = "ap" ] || continue
	uci -q set "wireless.\$sec.ssid=\$SSID"
	uci -q set "wireless.\$sec.encryption=\$ENCRYPTION"
	if [ "\$ENCRYPTION" = "none" ]; then
		uci -q delete "wireless.\$sec.key"
	else
		uci -q set "wireless.\$sec.key=\$KEY"
	fi
	uci -q set "wireless.\$sec.disabled=0"
done

uci -q commit wireless
printf '%s' "\$SIGNATURE" > "\$MARKER"
exit 0
EOF
chmod +x "$WIFI_SEED"
echo "wifi uci-defaults written: $WIFI_SEED"

# ---- ③ 源码级频宽注入（逐条校验命中）----
# 目标值与上游默认值相同时不做替换：替换结果与原串一致，cksum 不变，
# 会被误判成「未命中」。这类情况本来就已经是目标状态，跳过即可。
if [ -f "$WIFI_UC" ]; then
	if [ "$WIFI_2G_WIDTH" = "20" ]; then
		echo "wifi sed skip: 2.4G 频宽已经是上游默认 20"
	else
		sed_verify "$WIFI_UC" "s/width = 20;/width = $WIFI_2G_WIDTH;/g" "2.4G 频宽"
	fi
	if [ "$WIFI_5G_WIDTH" = "80" ]; then
		echo "wifi sed skip: 5G 频宽已经是上游默认 80"
	else
		sed_verify "$WIFI_UC" "s/width > 80)/width > $WIFI_5G_WIDTH)/g" "5G 频宽上限"
		sed_verify "$WIFI_UC" "s/width = 80;/width = $WIFI_5G_WIDTH;/g" "5G 频宽"
	fi
	if [ "$LEGACY_UC" -eq 1 ]; then
		sed_verify "$WIFI_UC" "s/ssid='.*'/ssid='$WRT_SSID'/g" "SSID"
		sed_verify "$WIFI_UC" "s/key='.*'/key='$WRT_WORD'/g" "密码"
		sed_verify "$WIFI_UC" "s/encryption='none'/encryption='$WIFI_ENCRYPTION'/g" "加密方式"
		sed_verify "$WIFI_UC" "s/country='.*'/country='$WIFI_COUNTRY'/g" "国家码"
	fi
fi

CFG_FILE="./package/base-files/files/bin/config_generate"
if [ -f "$CFG_FILE" ]; then
	#修改默认IP地址
	sed -i "s/192\.168\.[0-9]*\.[0-9]*/$WRT_IP/g" $CFG_FILE
	#修改默认主机名
	sed -i "s/hostname='.*'/hostname='$WRT_NAME'/g" $CFG_FILE
else
	warn "未找到 $CFG_FILE：后台地址 / 主机名的源码级注入已跳过"
fi

#配置文件修改
echo "CONFIG_PACKAGE_luci=y" >> ./.config
echo "CONFIG_LUCI_LANG_zh_Hans=y" >> ./.config
echo "CONFIG_PACKAGE_luci-theme-$WRT_THEME=y" >> ./.config

# ===== 主题配套包 =====
# 默认主题由 WRT_THEME 决定（当前 vantage）；luci-theme-bootstrap 已在脚本开头被
# 替换成 luci-theme-$WRT_THEME，故未安装的主题不会抢占默认样式。
# 各主题的配套包名并不统一（aurora → luci-app-aurora-config、vantage →
# luci-app-vantage 仪表盘、argon → luci-app-argon-config），无脑拼
# luci-app-$WRT_THEME-config 会写出不存在的符号，defconfig 阶段会被静默丢弃
# （QModem 仓库有 check_defconfig.py 硬断言，这里保持写法一致以免迁移时踩坑）。
THEME_PKG=""
case "$WRT_THEME" in
	aurora)  THEME_PKG="luci-app-aurora-config" ;;
	vantage) THEME_PKG="luci-app-vantage" ;;
	argon)   THEME_PKG="luci-app-argon-config" ;;
esac
if [ -n "$THEME_PKG" ]; then
	echo "CONFIG_PACKAGE_$THEME_PKG=y" >> ./.config
fi

# Aurora 保留为可选主题（编入固件但不再默认），可在「系统 → 语言和界面」切回
if [ "$WRT_THEME" != "aurora" ]; then
	echo "CONFIG_PACKAGE_luci-theme-aurora=y" >> ./.config
	echo "CONFIG_PACKAGE_luci-app-aurora-config=y" >> ./.config
fi

# ===== 默认主题种子（首启动 uci-defaults）=====
# 集合依赖换成 luci-theme-$WRT_THEME 只能保证「该主题被安装」，无法保证
# /etc/config/luci 的 mediaurlbase 指向它：该文件是 conffile，sysupgrade 保留旧
# 配置时仍写着上一代默认（/luci-static/aurora），而主题包自带的 30_luci-theme-*
# 脚本只在 luci.themes.<Name> 首次注册时才写 mediaurlbase，升级路径不会切换。
# 这里生成一个排在 30_* 之后执行的种子脚本：
#   - 主题目录不存在（未编入）则不动配置，避免留下坏路径；
#   - 用 luci.main.theme_seeded 记录已种子过的默认主题，同一代主题只种一次，
#     用户此后在 LuCI 里改的主题不会被每次升级重置；日后更换默认主题时该值
#     不等，种子脚本会重新生效。
THEME_SEED_DIR="./files/etc/uci-defaults"
mkdir -p "$THEME_SEED_DIR"
THEME_NAME="$(printf '%s' "${WRT_THEME:0:1}" | tr '[:lower:]' '[:upper:]')${WRT_THEME:1}"
cat > "$THEME_SEED_DIR/40-luci-default-theme" <<EOF
#!/bin/sh
# 出厂默认主题：构建时由 Scripts/Settings.sh 依据 WRT_THEME 生成，勿手改
THEME='$WRT_THEME'
THEME_NAME='$THEME_NAME'

[ -n "\$THEME" ] || exit 0
[ -d "/www/luci-static/\$THEME" ] || exit 0
[ "\$(uci -q get luci.main.theme_seeded)" = "\$THEME" ] && exit 0

uci -q set "luci.themes.\$THEME_NAME=/luci-static/\$THEME"
uci -q set luci.main.mediaurlbase="/luci-static/\$THEME"
uci -q set luci.main.theme_seeded="\$THEME"
uci -q commit luci
exit 0
EOF
chmod +x "$THEME_SEED_DIR/40-luci-default-theme"
echo "default theme seeded: $WRT_THEME"

#引入私有扩展配置
if [ -f "$GITHUB_WORKSPACE/Config/PRIVATE.txt" ]; then
	echo "Applying private configurations from PRIVATE.txt..."
	cat $GITHUB_WORKSPACE/Config/PRIVATE.txt >> ./.config
fi

#手动调整的插件
if [ -n "$WRT_PACKAGE" ]; then
	echo -e "$WRT_PACKAGE" >> ./.config
fi

# ===== 在线升级插件（两套固件都装）=====
# 包体由 Scripts/Packages-OnlineUpgrade.sh 在 Custom Packages 阶段 clone 到
# package/，Rust 后端由 WRT-CORE 的 Cross Compile Online Upgrade Backend 步骤
# 预编译后落到包内 root/usr/bin/online-upgrade（上游 Build/Compile 为空）。
# 依赖 rpcd-mod-ucode / ucode-mod-fs / ucode-mod-uci 由包 DEPENDS 自动拉取，
# defconfig 之后由 Custom Settings 校验三者确实为 y。
echo "CONFIG_PACKAGE_luci-app-online-upgrade=y" >> ./.config

# 按机型生成出厂升级源（./files/etc/config/online-upgrade，覆盖包自带的同名
# conffile）。必须在 .config 已包含上面的符号之后调用，脚本据此判断是否生效。
"$GITHUB_WORKSPACE/Scripts/OnlineUpgradePreset.sh" || exit 1
