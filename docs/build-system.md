# 🏗️ 云编译系统架构与双模组流水线原理

> 本文档说明 `OpenWRT-CI-H5000M` 如何通过一份编译配置驱动 `MT5700` 与 `MT5700M` 两套固件并行构建、互斥隔离、Rust 后端交叉预编译、独立 Release 发布与分组清理。日常下载与刷机指引请返回 [README](../README.md)。

---

## 目录

- [1. 核心设计：单配置 × 多模组矩阵](#1-核心设计单配置--多模组矩阵)
- [2. `ci-config.json` 配置解析机制](#2-ci-configjson-配置解析机制)
- [3. `ci_config.py` 子命令与解析规则](#3-ci_configpy-子命令与解析规则)
- [4. `WRT-CORE.yml` 双路差异化流水线](#4-wrt-coreyml-双路差异化流水线)
- [5. 模组插件互斥与源选择机制](#5-模组插件互斥与源选择机制)
- [6. Rust 预编译与包 Makefile 钩子](#6-rust-预编译与包-makefile-钩子)
- [7. 打包命名、发布与分组清理](#7-打包命名发布与分组清理)
- [8. 在线升级预设与版本标记](#8-在线升级预设与版本标记)
- [9. 缓存体系与日常维护工作流](#9-缓存体系与日常维护工作流)

---

## 1. 核心设计：单配置 × 多模组矩阵

本仓库与「按 `WRT_CONFIG` 分叉机型」的 CI 不同：**硬件只有 Hiveton H5000M 一款，固件分叉维度是 `WRT_MODEM`**（`MT5700` 或 `MT5700M`）。

```mermaid
flowchart TD
    C[.github/ci-config.json<br/>configs: MEDIATEK-WIFI-YES<br/>modems: MT5700 / MT5700M]
    A1[MTK-AUTO<br/>每周一 05:00 CST / 手动]
    A2[WRT-BUILD<br/>手动选择 CONFIG / SOURCE]
    M1[ci_config.py matrix<br/>展开 CONFIG × MODEM]
    M2[ci_config.py resolve<br/>解析源码分支并输出 modems 数组]

    subgraph Parallel["config 矩阵作业（fail-fast: false）"]
        B1[WRT-CORE · MT5700<br/>Rust mt5700d + Rust 风扇 v3.x]
        B2[WRT-CORE · MT5700M<br/>C mt5700m-transport + Shell 风扇 v2.1.1]
    end

    R1[Release Tag 前缀 ...-MT5700-]
    R2[Release Tag 前缀 ...-MT5700M-]
    CL1[清理 MT5700 分组旧 Release]
    CL2[清理 MT5700M 分组旧 Release]

    C --> A1
    C --> A2
    A1 --> M1
    A2 --> M2
    M1 --> B1 & B2
    M2 -->|needs.resolve.outputs.modems| B1 & B2
    B1 --> R1 --> CL1
    B2 --> R2 --> CL2
```

- **为什么不让用户手动选一个模组？** 两套插件都面向同一台设备的不同使用偏好，而且每次手动/定时任务并行编两套能让用户在 Releases 同时拿到最新同源基底的两个版本。矩阵设置了 `fail-fast: false`：即使 `MT5700M` 编译失败，已经跑通的 `MT5700` 依旧能正常发布。
- **所有路径都走矩阵**：`MTK-AUTO` 用 `ci_config.py matrix` 展开矩阵，`WRT-BUILD` 用 `resolve` 作业输出 `modems` JSON 再 `fromJSON` 展开矩阵。两者传入 `WRT-CORE` 的参数完全一致，唯一变量是 `matrix.MODEM` → `WRT_MODEM`。

---

## 2. `ci-config.json` 配置解析机制

| 字段 | 当前值 / 结构 | 作用 |
| :--- | :--- | :--- |
| `settings.runs_on` | `ubuntu-26.04` | 全部编译作业运行器版本 |
| `settings.timezone` / `default_zonename` / `default_timezone` | `Asia/Shanghai` / `Asia/Shanghai` / `CST-8` | 系统时区与默认时区字符串 |
| `settings.default_ntp_servers` | `ntp.tencent.com`、`time.cloudflare.com`、`ntp.aliyun.com` | 默认校时服务器列表 |
| `sources` | `VIKINGYFY/immortalwrt` → `owrt`；`immortalwrt/immortalwrt` → `master` | 源码仓库 → 分支映射表 |
| `modems` | `["MT5700", "MT5700M"]` | **本仓库特有的顶层模组列表**，驱动矩阵展开与合法性校验 |
| `configs` | 仅 1 项：`MEDIATEK-WIFI-YES` | 配置名、默认源码（`VIKINGYFY/immortalwrt`）、`arch`（`aarch64`）、`model`（`Hiveton H5000M (MT5700M)`）、`variant`（`h5000m`）、`allowed_sources`（两个源码仓库均允许） |

与 `H5000M-CI-Qmodem` 相比，本仓库配置里**没有 `pin_source` 字段**，`allowed_sources` 包含全部两个源码仓库，因此手动或定时都可以自由在 `owrt` 与 `master` 之间切换（`tag_rule` 会自动锚定到对应分支，不会跨分支误升）。

---

## 3. `ci_config.py` 子命令与解析规则

脚本位于 `.github/scripts/ci_config.py`，纯标准库实现，可在本地执行自检：

```bash
python3 .github/scripts/ci_config.py matrix --workflow MTK-AUTO
python3 .github/scripts/ci_config.py modems                 # 输出 ["MT5700","MT5700M"]
python3 .github/scripts/ci_config.py list-configs
python3 .github/scripts/ci_config.py list-sources
python3 .github/scripts/ci_config.py setting runs_on        # setting 后接 settings 的键名
python3 .github/scripts/ci_config.py resolve --config MEDIATEK-WIFI-YES --source immortalwrt/immortalwrt --format json
```

### `resolve_target` 中的模组处理

`resolve_target(data, name, source="", modem="")` 的行为：

1. 校验 `name` 在 `configs` 中存在。
2. `chosen = source or cfg["source"]`，要求 `chosen` 存在于 `sources` 且在 `allowed` 中（本仓库未启用 `pin_source`，传不在 `allowed` 的仓库会报错）。
3. 当顶层存在 `modems` 时：`resolved_modem = modem or modems[0]`（默认第一个即 `MT5700`），不在 `modems` 列表内则报错；返回结果里包含完整 `modems` 数组和标量 `modem`。
4. `--format gha` 输出 `modems=["MT5700","MT5700M"]`（JSON 字符串）。`WRT-BUILD` 的 `resolve` 作业只暴露 `outputs.modems`，随后矩阵使用 `MODEM: ${{ fromJSON(needs.resolve.outputs.modems) }}` 为每一行赋值 `WRT_MODEM`（因此标量 `modem` 的默认值不参与矩阵分叉）。

---

## 4. `WRT-CORE.yml` 双路差异化流水线

`WRT-CORE.yml` 仅声明 `workflow_call`，不可在 Actions 页面单独运行。它通过 `WRT_MODEM` 环境变量把同一条流水线拆成两条清晰的分支：

| 流水线阶段 | 共同步骤 | 仅 `MT5700` 执行（`WRT_MODEM != 'MT5700M'`） | 仅 `MT5700M` 执行（`WRT_MODEM == 'MT5700M'`） |
| :--- | :--- | :--- | :--- |
| 包源导入与结构检查 | 导入 `luci-app-online-upgrade`；`Packages.sh` 克隆两插件仓库并检查目录结构 | `luci-app-mt5700` 完整目录清单断言、CRLF→LF 清洗与权限设置、预编译 Makefile 钩子注入 | `Packages.sh` 的风扇源切到 `FAN789` 原版仓库，完整克隆结构检查 |
| 编译前冒烟测试 | — | `luci-app-mt5700` 包测试（含 `po2lmo` 语言包编译测试）与新版风扇插件静态/JS/JSON/i18n 测试（`WRT_MODEM != 'MT5700M'`） | `Smoke Test luci-app-mt5700m`：Shell 语法、USB 检测、温度/读数缓存、命令契约、热插拔防抖、流量接口测试，编译 `mt5700m-transport` C 程序并跑 Python 测试，检查 LuCI JS 语法、菜单 ACL JSON 与 `msgfmt` 翻译 |
| Rust 交叉编译 | `online-upgrade` 后端交叉编译（**两套固件都会执行**） | `Cross Compile Rust Backends`：风扇控制器宿主 `cargo test` + 交叉编译 + `mt5700d` 交叉编译与 ELF 自检 | **整步跳过**（Shell 风扇插件和 C 插件不需要 Rust 工具链） |
| `.config` 合并与校验 | 设备目标符号校验、`firmware-version` 校验、`make defconfig`、互斥强校验 | 追加 `Config/MT5700.txt` 并断言新插件 `=1`、旧插件 `=0` | 追加 `Config/MT5700M.txt` 并断言旧插件 `=1`、新插件 `=0` |
| 发布 | 打包 `sysupgrade` 等白名单镜像、SHA256 表写入 Release 正文、`softprops/action-gh-release@v3` | 上传至 `...-MT5700-...` Tag 的 Release | 上传至 `...-MT5700M-...` Tag 的 Release |

### 配置片段合并顺序

`Custom Settings` 中的合并逻辑：

```bash
# 普通固件构建（WRT_CONFIG 不含 test）：
cat Config/$WRT_CONFIG.txt Config/GENERAL.txt Config/${WRT_MODEM}.txt >> .config

# 特殊 TEST 配置分支（WRT_CONFIG 名含 "test"，不区分大小写）：
cat Config/$WRT_CONFIG.txt Config/${WRT_MODEM}.txt >> .config
```

随后运行 `Scripts/Settings.sh`（生成无线种子配置、默认主题种子、OTA 预设），紧接着流水线做三道硬校验：

1. **`firmware-version` 完整性**：`./files/etc/online-upgrade/firmware-version` 必须包含 `DEVICE` / `ARCH` / `BUILD_TIME` / `BUILD_SEQ` / `VERSION` 五个非空单引号字段，且 `VERSION` 等于 `WRT_DATE_DOT`（点分日期）。
2. **目标设备 Profile 防回退**：从 `Config/$WRT_CONFIG.txt` 提取 `CONFIG_TARGET_*_DEVICE_*=y` 符号，确认合并后的 `.config` 中设备符号生效（同时兼容 `MULTI_PROFILE=n/y` 两种符号形式），防止 `defconfig` 悄悄回退到 `target.mk` 的 `DEFAULT_PROFILE`（如 `openwrt_one`）导致最后镜像打包阶段才失败。
3. **`defconfig` 后模组互斥强校验**：统计最终 `.config` 中 `^CONFIG_PACKAGE_luci-app-mt5700=y$` 与 `^CONFIG_PACKAGE_luci-app-mt5700m=y$` 的行数，断言两者之和为 1 且开启的那个与 `WRT_MODEM` 严格一致（中文语言包符号也会同步核对）。

> 因为互斥校验放在 `make defconfig` **之后**、并且针对最终 `.config` 计数，所以无论是配置文件漏写、依赖项顺带拉入，还是有人在 `PACKAGE`（`WRT_PACKAGE`）输入框手动追加另一套主包，都会被当场拦截报错。

---

## 5. 模组插件互斥与源选择机制

`Scripts/Packages.sh` 中的 `WRT_MODEM` 分流：

- `WRT_MODEM = MT5700M` → `luci-app-h5000m-fancontrol` 拉取 `FAN789/luci-app-h5000m-fancontrol`（`main` 分支，纯 Shell 控制器）；`mt5700m-manager` 负责定时写模组温度到温度缓存文件。
- 其他（默认 `MT5700`） → 拉取 `LianXia233/luci-app-h5000m-fancontrol`（`main` 分支，v3.x Rust 控制器，支持通过本地 `127.0.0.1:8765` RPC 获取模组多路温感）。
- **风扇 LuCI 视图动态解析**（2026-12-28 起）：上游 `LianXia233/luci-app-h5000m-fancontrol` 自 v3.5.0 起为防浏览器缓存把视图改为带版本号文件名（如 `view/h5000m/fancontrol-3_5_0.js`，并由上游 `test-packaging.sh` 强制与 `PKG_VERSION` 同步）。`Packages.sh` 的 `FANCONTROL_REQUIRED` 与 `WRT-CORE.yml` 的 Smoke Test 均不再硬编码 `view/h5000m/fancontrol.js`，而是读取 `root/usr/share/luci/menu.d/luci-app-h5000m-fancontrol.json` 的 `action.path` 拼出 `htdocs/luci-static/resources/view/<path>.js` 做存在性与 `node --check` 校验（兼容 FAN789 的无版本号文件名与后续版本号升级）。
- `luci-app-h5000m-netmode` 统一拉取 `FAN789/luci-app-h5000m-netmode`。
- `luci-app-mt5700`（`LianXia233/luci-app-mt5700`）和 `luci-app-mt5700m`（`FAN789/luci-app-mt5700m`）两个仓库**都会被克隆**到 `package/` 下，但**只有 `Config/${WRT_MODEM}.txt` 对应的那份配置片段会被拼进 `.config`**，因此未选中的那个包只会存在于源码树而不会被选中编译（`defconfig` 后还有硬断言兜底）。
- QModem 在本仓库**刻意不克隆**（`Packages.sh` 中对应 `UPDATE_PACKAGE "qmodem" ...` 已注释掉）：QModem 同样会抢占蜂窝模组 AT 串口，本仓库只专注 MT5700 / MT5700M 两条路线。

---

## 6. Rust 预编译与包 Makefile 钩子

### 为什么不能在 buildroot 里直接跑 cargo？

OpenWrt 正式固件编译阶段的 `PATH` 只有交叉工具链（`rules.mk` 导出 `TARGET_PATH`），里面没有宿主 `cargo` / `rustc`；而让 buildroot 自己去编译 `feeds/packages/lang/rust`（`rust/host`）意味着从源码编译 LLVM 与 rustc，耗时 1～2 小时以上且占用十几 GB 磁盘。且自 2026 年 12 月起，`immortalwrt/packages` 已删除 `lang/rust`（提交 `3a9f8b5d`，宿主 Rust 工具链迁入主源码 `tools/rust` 并安装到 `staging_dir/host/bin`，仅含宿主 std），buildroot 自带 Rust 不再适合直接交叉编译 musl target。因此本仓库采用「**CI 宿主交叉编译静态二进制 + 改写包 Makefile `compile:` 目标**」方案：

1. **工具链准备（`Prepare Rust Toolchain`）**：安装 rustup 官方 stable 与 `aarch64-unknown-linux-musl` target；用 Python venv 从 PyPI 安装官方二进制 wheel `ziglang==0.13.0`；生成包装脚本 `/tmp/zig-wrap/zig-cc` 和 `/tmp/zig-wrap/zig-ar`，在调用真正的 `zig cc` / `zig ar` 前过滤掉 cargo/cc-rs 传入的 `--target=` 参数与 Cortex-A53 errata 修复选项（匹配 `*fix-cortex-a53*`，同时覆盖旧版 `--fix-cortex-a53-843419` 与 rustc 1.101 起传入链接器的 `-mfix-cortex-a53-843419`；zig 0.13 内建 clang 18 不识别该选项，会报 `Unknown Clang option`），再显式传入 zig 的 target。
2. **风扇控制器交叉编译**（`Cross Compile Rust Backends`）：
   - 先在宿主执行 `cargo test --locked --release`（零依赖 crate，1～2 分钟跑完全量单测）。
   - 交叉编译使用 `.cargo/config.toml` 固定的 `rust-lld` 自包含静态 musl 链接，不依赖外部 libc 编译器。
   - **产物自检**：`file` 必须是 `ARM aarch64` 且 `statically linked`，`readelf -d` 必须显示 `no dynamic section`，体积不小于 `65536` 字节。
   - 落到 `package/luci-app-h5000m-fancontrol/src/prebuilt/h5000m-fancontrol`。
3. **`mt5700d` 交叉编译**：
   - 目录 `package/luci-app-mt5700/src/rust`，导出 `CARGO_TARGET_..._LINKER=/tmp/zig-wrap/zig-cc` 与 `RUSTFLAGS="-C link-self-contained=no"`（因 `rustls` 依赖 `ring`，含 C/汇编代码，由 `zig cc` 提供 musl libc 与启动文件）。
   - 编译带 `timeout` 收束和最多一次自动重试；完成后同样做静态 ELF 检查与体积闸门（不小于 `1000000` 字节），复制到 `package/luci-app-mt5700/src/prebuilt/mt5700d`。
4. **Makefile 预编译钩子（`Scripts/Packages.sh`）**：
   - `PREPARE_MT5700_PREBUILT` 通过内联 Python 脚本将上游 `src/Makefile` 的 `compile:` 到 `install:` 之间的块替换为 `MT5700_PREBUILT_HOOK`：若 `$(CURDIR)/prebuilt/mt5700d` 存在且可执行就直接复制到 `$(BIN)`，否则回退原 cargo 命令。
   - 注入前后有严格幂等标记和正则替换次数断言（必须恰好替换 1 处，且存在 `install:` 目标），上游若改了 Makefile 结构会在导入阶段立即报错提醒人工复核，不会静默编出旧逻辑。
   - 风扇插件 `Makefile` 同理改写 `compile` 规则优先使用 `src/prebuilt/h5000m-fancontrol`，并把解析期找不到 `cargo` 时的 `$(error)` 降级为 `$(warning)`（正则兼容 `cargo not found in PATH` 与 2026-12-23 起的新文案 `cargo not found via rustup or PATH - ...`），使 buildroot 解析 Makefile 阶段不会提前失败。
5. **在线升级后端（`Cross Compile Online Upgrade Backend`）**：两套固件都会执行（`if: env.WRT_TEST != 'true'`）。同样用 rustup + `zig cc` 交叉编译，并加 `-C target-cpu=cortex-a53`（避免使用 `-C target-cpu=native` 把 x86_64 Runner 的宿主指令集编进 ARM 二进制），最终静态 musl 二进制放到 `package/luci-app-online-upgrade/root/usr/bin/online-upgrade`（包 `Makefile` 的 `INSTALL_BIN` 来源）。

---

## 7. 打包命名、发布与分组清理

### `package-firmware.sh` 命名与冲突自检

- **机型名解析**：根据 `.config` 中的目标设备（`WRT_DEVICE`）在 `target/linux/*/image/*.mk` 里匹配 `define Device/<设备>` 块内的 `DEVICE_MODEL :=` 值（本仓库解析为 `H5000M`），取不到才退回 OpenWrt 内部设备名。
- **统一前缀**：`ASSET_PREFIX="${WRT_MODEL}-${WRT_MODEM}-${WRT_ARCH}-${WRT_DATE_DOT}"`（如 `H5000M-MT5700-aarch64-26.12.21`）。
- **白名单与冲突拒绝**：剥掉 `squashfs-` / `initramfs-` 等前缀后，只保留 `sysupgrade`、`factory`、`combined`、`combined-efi`、`image`、`image-efi`；若目标目录 `./upload/` 已存在同名文件，直接 `exit 1` 拒绝发布，避免两个镜像互相覆盖。
- **SHA256 表**：计算 `upload/*` 的标准 `sha256sum`，通过 `WRT_SHA256_TABLE` 环境变量写入 Release 正文末尾的代码块，**不额外上传 `.sha256` 文件**。

### Tag、清理粒度与隔离效果

- **Tag 格式**：`<WRT_CONFIG>-<WRT_INFO>-<WRT_BRANCH>-<WRT_MODEM>-<YY.MM.DD-HH.MM.SS>`（全部基于北京时间 `TZ=Asia/Shanghai` 计算）。
- **发布工具**：`softprops/action-gh-release@v3`（Node 24 运行时）。
- **发布后清理**：

  ```bash
  bash .github/scripts/clean-old-releases.sh \
    --group-prefix "${WRT_CONFIG}-${WRT_INFO}-${WRT_BRANCH}-${WRT_MODEM}-" \
    --keep-tag "${WRT_CONFIG}-${WRT_INFO}-${WRT_BRANCH}-${WRT_MODEM}-${WRT_DATE}"
  ```

  分组前缀里包含完整模组名加连字符，因此 `MT5700` 的历史清理只删 `...-MT5700-` 开头的 Release，绝不会误删 `...-MT5700M-...`。同理，同一模组若分别用 `owrt` 和 `master` 源码手动构建，也会各自保留自己分支线的最新版 Release。

---

## 8. 在线升级预设与版本标记

`Scripts/OnlineUpgradePreset.sh` 由 `Scripts/Settings.sh` 末尾调用（若 `luci-app-online-upgrade` 未在 `.config` 中启用则跳过生成）。

### 关键规则推导

1. **设备名与型号解析**：直接从 `Config/${WRT_CONFIG}.txt` 中 grep `CONFIG_TARGET_*_DEVICE_*=y` 推导出平台 `PLATFORM` 与 OpenWrt 设备名 `DEVICE_NAME`，再到源码 `image/*.mk` 里解析出 `MODEL`（`H5000M`）。无需在脚本里硬编码机型字符串。
2. **资产正则**：

   ```bash
   PATTERN="^${MODEL}-${WRT_MODEM}-${WRT_ARCH}-[0-9.]+-sysupgrade\\.bin\$"
   # 例：^H5000M-MT5700-aarch64-[0-9.]+-sysupgrade\.bin$
   #     ^H5000M-MT5700M-aarch64-[0-9.]+-sysupgrade\.bin$
   ```

   - `aarch64` 架构段供升级插件判断兼容架构；
   - 点分日期 `[0-9.]+` 匹配 `YY.MM.DD`，兼容版本新旧比较；
   - 模组两侧均为 `-`，保证 `MT5700` 不会匹配 `MT5700M`。
3. **Tag 规则**：`TAG='latest'`，`BRANCH_RE` 转义 `.`；当 `WRT_INFO` 和 `BRANCH_RE` 都存在时，`tag_rule` 为 `^${WRT_CONFIG}-${WRT_INFO}-${BRANCH_RE}-${WRT_MODEM}-`，否则退化为 `^${WRT_MODEM}-`（纯手动本地构建兜底）。
4. **自检与 11 键断言**：断言 `/etc/config/online-upgrade` 恰好包含 `EXPECT_KEYS=11` 个 `option`，并核对 4 个核心键的值；用 `26.11.09` 样例文件名与 `26.11.09-18.27.39` 样例 Tag 做正则匹配测试，不过即中止编译。
5. **版本标记文件**：写入 `./files/etc/online-upgrade/firmware-version`：
   - `DEVICE` = `MODEL`（`H5000M`，注意不是 `WRT_CONFIG`）；
   - `ARCH` = `WRT_ARCH`；
   - `VERSION` = 点分日期 `YY.MM.DD`（依次尝试 `WRT_DATE_DOT`、`WRT_DATE_SHORT`、实时北京时间兜底，必须是 `NN.NN.NN` 形状）；
   - `BUILD_TIME` 带 `+08:00` 时区，`BUILD_SEQ` 取 `seq-<GITHUB_RUN_ID>`（单调递增且同一 Run 重跑不变）。

---

## 9. 缓存体系与日常维护工作流

### 缓存设计

| 缓存类型 | Key 结构 | 回退策略与作用 |
| :--- | :--- | :--- |
| 工具链与 `ccache` | `wrt-tc-<WRT_TARGET>-<WRT_INFO>-<WRT_BRANCH>-<WRT_HASH>` | `restore-keys` 按去掉 hash 的前缀回退命中上次缓存。即使源码有新提交，已编好的交叉工具链和 `staging_dir/host*` 依然能复用，避免冷编译超时死循环 |
| 源码包下载 `dl` | `wrt-dl-<WRT_INFO>-<WRT_BRANCH>-<WRT_HASH>` | 按源码仓库与分支跨模组共享下载目录（MT5700 下载过的包源，MT5700M 直接命中） |
| Rust cargo 缓存 | 缓存键**刻意不包含 `WRT_MODEM`**（只把存在的 `Cargo.lock` 参与 hash） | 两套固件的 `online-upgrade` 后端以及 MT5700 的两个 Rust 程序共享 `~/.cargo` registry 与 target 编译产物 |
| 缓存保存时机 | 作业末尾用 `if: always() && env.WRT_TEST != 'true' ...` | 即使中途编译失败也保存已下载源码包与已编好的工具链/依赖，下次运行可断点续编 |

### `Auto-Clean` 与 `Cache-Clean`

- `Auto-Clean` 定时（每天 05:00 CST）**只执行** `clean-workflow-runs.sh --days 30` 删除 30 天前的 Actions 运行记录，绝不碰 Releases；手动触发且 `clean_releases=true` 时才会按 `keep_latest_per_device` 决定跑 `--keep-latest` 还是 `--all`（默认值有清空风险，见 README 的 `CAUTION` 提示）。
- `Cache-Clean` 定时（**每周一 04:00 CST**，cron `0 20 * * 0`）执行默认的 `keep-latest` 模式，按缓存前缀保留最新一份，防止旧缓存无限堆积吃满 GitHub 免费配额；手动运行也可选择 `all` 彻底清空以排查损坏缓存。

---

<div align="center">

[← 返回 README](../README.md) · [查看二次定制指南](customization.md) · [Releases](https://github.com/LianXia233/OpenWRT-CI-H5000M/releases)

</div>
