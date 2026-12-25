# 🛠️ Fork 二次定制与本地调试指南

> 本文帮助你将本仓库 Fork 为自己专属的 H5000M 双方案固件仓库，自定义无线默认值、软件包、模组方案组合、升级源或调整构建矩阵。

---

## 目录

- [1. Fork 快速部署清单](#1-fork-快速部署清单)
- [2. 修改出厂参数（含开启 Wi-Fi 7 BE 模式）](#2-修改出厂参数含开启-wi-fi-7-be-模式)
- [3. 自定义软件包与第三方仓库](#3-自定义软件包与第三方仓库)
- [4. 调整模组矩阵：只编单套或换模组顺序](#4-调整模组矩阵只编单套或换模组顺序)
- [5. 修改在线升级源为自己的仓库](#5-修改在线升级源为自己的仓库)
- [6. 调整预编译与插件源码](#6-调整预编译与插件源码)
- [7. 本地手动构建模拟流程](#7-本地手动构建模拟流程)
- [8. 红线与常见踩坑](#8-红线与常见踩坑)

---

## 1. Fork 快速部署清单

1. **Fork 仓库并启用 Actions**：在 GitHub 上 Fork 后进入 `Actions` 标签页点击启用工作流（GitHub 默认禁用 Fork 的 Actions 与定时任务）。
2. **检查写权限**：工作流 YAML 已内置 `permissions: { contents: write, actions: write }`，使用 GitHub 自动生成的 `secrets.GITHUB_TOKEN` 即可创建 Release、上传固件和清理旧版本，**不需要自己创建或存储 PAT**。
3. **改门户归属（推荐）**：仓库自带的在线固件门户（`index.html` 与 `assets/app.js`）拉取 Releases 的仓库名写死在脚本常量里：
   - `assets/app.js` 顶部的 `const REPO_OWNER = 'LianXia233'` 和 `const REPO_NAME = 'OpenWRT-CI-H5000M'` 改成你的 GitHub 用户名与仓库名；
   - `index.html` 中的 GitHub 仓库链接与底部仓库链接按需替换为你的地址；
   - 如果你希望门户「源码说明」等文案同步更新，可直接编辑 `index.html` 中的说明段落（纯静态文件，改完提交即自动发布）。
4. **开启 GitHub Pages**（如 Fork 后未自动启用）：`Settings → Pages → Build and deployment → Source` 选 `Deploy from a branch`，选 `main` / `/(root)` 保存即可。门户是纯前端静态页，浏览器直接请求 GitHub 公开 API，不需要后端服务器。
5. **先跑一次配置预演**：在 `WRT-BUILD` 手动触发时将 `TEST` 勾选为 `true`，验证配置合并、包导入与 `defconfig` 校验都能通过后，再正式编译（正式编译默认 `TEST=false`）。

> **Node 版本与公开脱敏约束**：本仓库工作流使用 Node 24 原生版 Actions（如 `actions/checkout@v7`、`actions/cache/restore@v6`、`softprops/action-gh-release@v3`）。二次定制升级 Action 版本时请保持 Node 24 原生版本。切勿在公开仓库提交 Token、私有订阅或家庭宽带凭据。

---

## 2. 修改出厂参数（含开启 Wi-Fi 7 BE 模式）

所有出厂网络、无线与主题默认值集中在 **`Config/OWRT-DEFAULT.txt`**，由 `.github/scripts/load-defaults.sh` 的白名单加载器读取（只认白名单内变量，文件修改后无需改 YAML 即可生效）。

### 常用配置项

| 变量 | 当前默认值 | 说明与可改范围 |
| :--- | :--- | :--- |
| `WRT_IP` / `WRT_PW` | `192.168.10.1` / `无` | LAN 口 IP 与 root 密码（`无` 表示初始无密码，直接回车登录） |
| `WRT_NAME` | `OWRT` | 系统主机名 |
| `WRT_THEME` | `vantage` | 默认主题（`Packages.sh` 已拉取 `vantage`、`argon`、`aurora` 三个主题；支持 `argon` / `aurora` 对应配置包映射） |
| `WRT_SSID` / `WRT_WORD` | `OWRT` / `12345678` | Wi-Fi 名称与密码（密码须为 8–63 位可打印 ASCII，不含 `'` 或 `\`） |
| `WIFI_ENCRYPTION` | `psk-mixed` | Wi-Fi 加密策略（如 `psk2+ccmp` 等标准写法） |
| `WIFI_COUNTRY` | `CN` | 国家/地区码 |
| `WIFI_2G_WIDTH` / `WIFI_5G_WIDTH` | `40` / `160` | 2.4G / 5G 频宽数值 |
| `WIFI_2G_MODE` / `WIFI_5G_MODE` | `AX` / `AX` | **无线世代模式**：`AX` 映射为 `HE`（802.11ax），`BE` 映射为 `EHT`（802.11be / Wi-Fi 7） |
| `WRT_TIMEZONE` / `WRT_ZONENAME` | `CST-8` / `Asia/Shanghai` | 时区字符串与 LuCI 时区名称 |
| `WRT_NTP_SERVERS` | `"ntp.tencent.com time.cloudflare.com ntp.aliyun.com"` | 出厂默认 NTP 列表 |

### 示例：让出厂默认开启 Wi-Fi 7（BE）

本仓库硬件支持 Wi-Fi 7，但默认配了 `WIFI_2G_MODE=AX` 与 `WIFI_5G_MODE=AX`。想让新刷固件默认就跑 802.11be，只需在 `Config/OWRT-DEFAULT.txt` 改为：

```bash
WIFI_2G_MODE=BE
WIFI_5G_MODE=BE
```

`Scripts/Settings.sh` 会自动把 `htmode` 生成为 `EHT40` 与 `EHT160`，并在首次开机种子里强制应用。若你新增了白名单外的自定义变量，记得同步在 `.github/scripts/load-defaults.sh` 的 `DEFAULTS_WHITELIST` 中登记。

### 主题种子的幂等保护

`Settings.sh` 会生成 `40-luci-default-theme` uci-defaults 脚本：只在 `luci.main.theme_seeded` 尚未等于当前主题时写入一次默认主题。这意味着刷机后用户自己切换的主题不会在后续 OTA 时被强制改回默认主题。

---

## 3. 自定义软件包与第三方仓库

### 三种修改层级

1. **单次临时调整（不改仓库文件）**：在 `WRT-BUILD` 或 `MTK-AUTO` 的 `PACKAGE` 多行输入框里写标准 Kconfig 行，例如：
   ```text
   CONFIG_PACKAGE_luci-app-openclash=y
   CONFIG_PACKAGE_luci-app-vnt=y
   ```
   它会被 `Settings.sh` 追加到 `.config` 末尾（位于 `GENERAL.txt` 和模组片段之后，因此同包同名键最后生效）。
2. **长期修改共享包**：编辑 `Config/GENERAL.txt`（对 `MT5700` 与 `MT5700M` 两套固件同时生效）。
3. **只给某一套固件加包**：编辑 `Config/MT5700.txt`（只进新栈固件）或 `Config/MT5700M.txt`（只进经典栈固件）。
   - 示例：只想给经典栈固件额外加一个工具而不想污染新栈固件，把 `CONFIG_PACKAGE_xxx=y` 加进 `Config/MT5700M.txt` 即可（前提是不会与另一套插件产生串口冲突）。

### 添加新第三方源码

在 `Scripts/Packages.sh` 中仿照现有条目添加 `UPDATE_PACKAGE`：

```bash
UPDATE_PACKAGE "quickfile" "sbwml/luci-app-quickfile" "main"
UPDATE_PACKAGE "ddns-go" "sirpdboy/luci-app-ddns-go" "main"
```

`UPDATE_PACKAGE` 函数会自动处理同名旧目录清理、克隆与必要的文件整理，拉取后你再到对应 `Config/*.txt` 中添加 `CONFIG_PACKAGE_*=y` 即可。注意：**只负责让包可被 Kconfig 发现**，具体选中仍由配置片段决定。

---

## 4. 调整模组矩阵：只编单套或换模组顺序

本仓库的模组列表来自 `.github/ci-config.json` 顶层的 `"modems": ["MT5700", "MT5700M"]`。同时驱动：

- `MTK-AUTO` 的 `ci_config.py matrix --workflow MTK-AUTO` 矩阵展开；
- `WRT-BUILD` 的 `resolve` 输出 `modems` 数组驱动的矩阵展开；
- `ci_config.py resolve` 对标量 `modem` 的合法性校验；
- `WRT-CORE` 里 `case "$WRT_MODEM" in MT5700) ... MT5700M) ...` 的合法值断言。

### 场景 A：临时只想编译一套 `MT5700`

在 Fork 仓库中把 `ci-config.json` 的 `"modems"` 改为：

```json
"modems": ["MT5700"]
```

这样定时与手动触发都会只展开为 1 个作业，省一半 Runner 并发资源。改回 `["MT5700", "MT5700M"]` 即恢复双产出。

### 场景 B：调换两套 Release 发布的先后 / 默认模组

`ci_config.py` 中数组第一个元素是标量 `modem` 的默认值（影响直接以 `ci_config.py resolve` 本地解析或手动调 `WRT-CORE` 且未显式传 `WRT_MODEM` 时的默认 `MT5700`）。调换数组顺序不会影响互斥校验（`WRT-CORE` 显式用 `case "$WRT_MODEM"` 严格校验）。

### 不建议自行新增第三套模组名

`WRT-CORE` 的互斥校验写死了只认识 `MT5700` 和 `MT5700M`（`case "$WRT_MODEM"` 里对未知字符串直接报 `非法，只支持 MT5700 / MT5700M`），且 `Packages.sh` 的风扇源分支也只按 `MT5700M` 与非 `MT5700M` 二分。新增全新插件栈需同步修改 `WRT-CORE` 的 `case` 分支、对应 `Config/<MODEM>.txt` 以及打包命名说明。

---

## 5. 修改在线升级源为自己的仓库

Fork 后如果不改升级源，你的固件会去检查原作者仓库的 Releases 并升级回作者的固件，务必按下面方式改成你自己的仓库：

1. 编辑 `Scripts/OnlineUpgradePreset.sh` 第 43 行附近的默认仓库名：
   ```bash
   UPGRADE_REPO="${ONLINE_UPGRADE_SOURCE_REPO:-你的用户名/OpenWRT-CI-H5000M}"
   ```
2. 或者只给单台已刷机设备改 UCI 配置：
   ```sh
   uci set online-upgrade.settings.repo='你的用户名/OpenWRT-CI-H5000M'
   uci commit online-upgrade
   ```
3. **注意 Tag 前缀匹配**：你的 Fork 如果用的是 `VIKINGYFY/owrt` 源码，Tag 仍是 `<配置>-<owner>-<分支>-<模组>-<时间>` 格式（`owner` 指**源码仓库**的 owner 如 `VIKINGYFY`，不是固件仓库的 owner！`tag_rule` 匹配的是 `WRT_INFO` 即源码 owner，因此无需担心固件仓库改名导致 `tag_rule` 失配）。

---

## 6. 调整预编译与插件源码

### 修改 `luci-app-mt5700` / 风扇插件版本

`Packages.sh` 从对应仓库的 `main` 分支拉取源码，并在拉取后用 `PKG_VERSION` 与 `src/rust/Cargo.toml` 的 `version` 记录版本字符串写入 Release 正文。

- 想锁定特定版本/分支：修改 `Packages.sh` 中对应 `UPDATE_PACKAGE` 的第三个参数（分支名）或克隆后 checkout 指定 tag/commit。
- **修改 `src/Makefile` 结构需谨慎**：`PREPARE_MT5700_PREBUILT` 会匹配 `src/Makefile` 中 `compile:` 到 `install:` 的整段文本并用正则 `re.subn` 替换为 `MT5700_PREBUILT_HOOK`。如果你改了上游目录名（例如包目录不叫 `luci-app-mt5700`），需要同步改 `Packages.sh` 中的 `MT5700_DIR`、结构断言列表 `MT5700_REQUIRED` 以及 `WRT-CORE` 中预编译输出路径。
- **风扇插件 Makefile 预编译注入**：在 `Packages.sh` 后半段同样对 `luci-app-h5000m-fancontrol` 做了预编译分支注入（仅在 MT5700 Rust 版风扇源码上生效；MT5700M 的 FAN789 纯 Shell 版无 Rust Makefile）。修改风扇源仓库后注意 `WRT-CORE` 冒烟测试和 `Packages.sh` 中 `prebuilt/h5000m-fancontrol` 路径一致。

### FullCone 内核包源码差异

`Config/GENERAL.txt` 带有 `kmod-nft-fullcone=y`：
- 在 `immortalwrt/immortalwrt` 官方主线上该内核包存在，正常编译；
- 在 `VIKINGYFY/immortalwrt`（`owrt` 分支）上使用内置 `fullconenat-sonic` 补丁实现 FullCone，树里没有 `kmod-nft-fullcone` 包。`Settings.sh` 会自动检查 `./package/` 下是否存在 `KernelPackage/nft-fullcone` 定义，没有则把 `CONFIG_PACKAGE_kmod-nft-fullcone=` 行从 `.config` 删除，避免 `defconfig` 失败。**不要在配置里强行写死阻止这一自适应逻辑**。

---

## 7. 本地手动构建模拟流程

推荐在与 CI 一致的 **Ubuntu 26.04** 环境（Docker 容器或 WSL2）中复现，先安装 `.github/scripts/setup-build-env.sh` 和 `.github/scripts/patch-init-env.py` 处理的基础依赖：

```bash
docker run -it --rm -v "$PWD":/ci -w /build ubuntu:26.04 bash
apt-get update
# 参考 /ci/.github/scripts/setup-build-env.sh 安装编译依赖与宿主 rustup
```

在 `./wrt`（ImmortalWrt 源码目录）模拟 `WRT_MODEM=MT5700` 的配置阶段：

```bash
export GITHUB_WORKSPACE="$(dirname "$PWD")"
export WRT_CONFIG="MEDIATEK-WIFI-YES" WRT_MODEM="MT5700" \
       WRT_ARCH="aarch64" WRT_MODEL="Hiveton H5000M (MT5700M)" \
       WRT_INFO="VIKINGYFY" WRT_BRANCH="owrt"
export WRT_CONFIG_FILE="$GITHUB_WORKSPACE/Config/$WRT_CONFIG.txt"

# 1. feeds 初始化后导入 online-upgrade 与第三方包
./scripts/feeds update -a && ./scripts/feeds install -a
cd package && bash "$GITHUB_WORKSPACE/Scripts/Packages-OnlineUpgrade.sh" \
  && bash "$GITHUB_WORKSPACE/Scripts/Packages.sh" \
  && bash "$GITHUB_WORKSPACE/Scripts/Handles.sh" && cd ..

# 2. 拼接配置片段并生成设置
cat "$WRT_CONFIG_FILE" "$GITHUB_WORKSPACE/Config/GENERAL.txt" \
    "$GITHUB_WORKSPACE/Config/${WRT_MODEM}.txt" >> .config
bash "$GITHUB_WORKSPACE/Scripts/Settings.sh"
make defconfig -j$(nproc)

# 3. 手动做一遍互斥检查
grep -E '^CONFIG_PACKAGE_luci-app-mt5700m?=' .config
```

> 本地非 CI 环境下，`OnlineUpgradePreset.sh` 需要能读到 `Config/${WRT_CONFIG}.txt`（通过 `GITHUB_WORKSPACE` 定位）以及源码树内已存在的目标设备 Makefile（解析 `MODEL`）才会生成预设；缺少 `WRT_INFO` 时 `tag_rule` 会自动退化为 `^${WRT_MODEM}-`。如果本地没装 rustup 和 zig，正式编译前可以只跑到 `make defconfig` 验证配置（在线升级包 `Build/Compile` 为空，不注入预编译二进制的话后续编译会报缺少后端二进制，所以完整固件编译请务必按 `WRT-CORE.yml` 步骤先交叉编译 `online-upgrade`）。

---

## 8. 红线与常见踩坑

- **红线 1：不要在 `PACKAGE` 里混开两套模组主包**。互斥断言在 `make defconfig` 后执行，会直接让构建失败——这是刻意保护设备串口不被两个守护进程争抢，不要为了绕过它去注释掉校验。
- **红线 2：不要用 `-C target-cpu=native` 交叉编译 ARM 二进制**。CI 编译机的 CPU 是 x86_64，native 会把 x86 指令编进 aarch64 目标程序导致路由器上无法运行；仓库显式固定 `cortex-a53`。
- **CRLF 与可执行权限**：在 Windows 上改完 `Scripts/*.sh` 提交后确认换行符是 LF（`.gitattributes` 已配置行尾规则，提交前可用 `git config core.autocrlf` 检查）；本仓库 `Packages.sh` 与 `WRT-CORE` 都会对包内关键脚本做 CRLF→LF 清洗和 `chmod 0755`，但自定义脚本仍需自己检查。
- **缓存配额满导致构建失败**：本仓库工具链与 Rust 缓存较多，Fork 仓库若看到 cache 配额满报错，手动运行一次 `Cache-Clean`（选 `keep-latest`）清理旧前缀缓存即可。
- **手动 `Auto-Clean` 默认值陷阱**：手动触发 `Auto-Clean` 前务必阅读 README 的 `CAUTION` 提示，不勾选 `keep_latest_per_device` 会删除全部历史固件和 Tag。

<div align="center">

[← 返回 README](../README.md) · [查看云编译系统架构文档](build-system.md)

</div>
