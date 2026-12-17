#!/usr/bin/env bash
# SPDX-License-Identifier: MIT
# Copyright (C) 2026 VIKINGYFY
# 产物挑选、重命名与 SHA256 表生成（OpenWRT-CI-H5000M）。
# 命名规则（保持既有输出不变）：
#   <DEVICE_MODEL>-<WRT_MODEM>-<WRT_ARCH>-<YY.MM.DD>-<镜像类型>.<扩展名>
# Release 标签仍由 WRT-CORE 的 Release 步骤生成，不在本脚本内改写。
set -euo pipefail

WORKSPACE="${GITHUB_WORKSPACE:-$(pwd)}"
cd "$WORKSPACE/wrt"
mkdir -p ./upload/

# 产物统一命名：<机型>-<模组插件>-<架构>-<编译日期>-<镜像类型>.<扩展名>
# 机型取 OpenWrt 设备定义里的 DEVICE_MODEL（H5000M），模组插件取 WRT_MODEM（MT5700 / MT5700M）。
if [ -z "${WRT_DEVICE:-}" ]; then
	echo "::error::未能从 Config/$WRT_CONFIG.txt 解析目标设备（CONFIG_TARGET_*_DEVICE_*=y），无法生成产物名"
	exit 1
fi
WRT_MODEL=$(grep -rhA10 "^define Device/$WRT_DEVICE$" target/linux/*/image/*.mk 2>/dev/null \
	| sed -n 's/^[[:space:]]*DEVICE_MODEL[[:space:]]*:=[[:space:]]*//p' | head -1)
WRT_MODEL="${WRT_MODEL:-$WRT_DEVICE}"
# v2.7 三仓库统一：<机型>-<模组>-<架构>-<YY.MM.DD>-<类型>.<ext>
ASSET_PREFIX="${WRT_MODEL}-${WRT_MODEM}-${WRT_ARCH}-${WRT_DATE_DOT}"
echo "产物前缀：$ASSET_PREFIX（设备 ${WRT_DEVICE}，架构 ${WRT_ARCH}）"

if [[ "${WRT_TEST:-}" != 'true' ]]; then
	echo "WRT_KVER=$(find ./bin/targets/ -type f -name "*.manifest" -exec grep -oP '^kernel - \K[\d\.]+' {} \;)" >> "$GITHUB_ENV"
	echo "WRT_LIST=$(find ./bin/targets/ -type f -name "*.manifest" -exec grep -oP '^luci-(app|theme)[^ ]*' {} \; | tr '\n' ' ')" >> "$GITHUB_ENV"

	find ./bin/targets/ -iregex ".*\(buildinfo\|json\|sha256sums\|packages\)$" -exec rm -rf {} +

	# 只发布「可直接刷写的完整固件」：按镜像类型白名单精确挑选
	for FILE in $(find ./bin/targets/ -type f -iname "*$WRT_DEVICE*"); do
		BASE="$(basename "$FILE")"
		EXT="$(printf '%s' "$BASE" | cut -d '.' -f 2-)"
		NAME="$(printf '%s' "$BASE" | cut -d '.' -f 1)"
		IMG_SLUG="$(printf '%s' "$NAME" | sed -E \
			-e "s/^.*${WRT_DEVICE}-//" \
			-e 's/^squashfs-//' \
			-e 's/^initramfs-//')"
		case "$IMG_SLUG" in
			sysupgrade | factory | combined | combined-efi | image | image-efi)
				NEW_FILE="$ASSET_PREFIX-$IMG_SLUG.$EXT"
				if [ -e "./upload/$NEW_FILE" ]; then
					echo "::error::产物名冲突：$NEW_FILE（同一镜像类型出现多个文件），拒绝发布以免互相覆盖"
					exit 1
				fi
				mv -f "$FILE" "./upload/$NEW_FILE"
				echo "[keep]   $BASE -> $NEW_FILE"
				;;
			*)
				echo "[filter] $BASE (slug=${IMG_SLUG:-空})"
				;;
		esac
	done

	# 发布前自检：upload 必须非空，且每个文件都命中固件文件名白名单
	UPLOAD_COUNT=$(find ./upload/ -maxdepth 1 -type f | wc -l)
	if [ "$UPLOAD_COUNT" -eq 0 ]; then
		echo "::error::upload 为空，未产出任何完整固件，拒绝发布"
		exit 1
	fi
	for f in ./upload/*; do
		[ -f "$f" ] || continue
		case "$(basename "$f")" in
			*-sysupgrade.bin | *-factory.bin | *-sysupgrade.itb | *-factory.itb | *-combined.img.gz | *-combined.vmdk | *-combined-efi.img.gz | *-combined-efi.vmdk | *-image.iso | *-image-efi.iso) ;;
			*) echo "::error::upload 出现非固件文件：$(basename "$f")"; exit 1 ;;
		esac
	done
	echo "=== 待发布固件（$UPLOAD_COUNT 个）==="
	ls -lh ./upload/

	# 固件 SHA256 表写入 Release 正文（标准 sha256sum 格式，不新增资产）
	{
		echo "WRT_SHA256_TABLE<<WRT_SHA256_EOF"
		echo ""
		echo "### 固件校验（SHA256）"
		echo ""
		echo '```'
		( cd ./upload && sha256sum * )
		echo '```'
		echo "WRT_SHA256_EOF"
	} >> "$GITHUB_ENV"

	make clean -j"$(nproc)"
fi