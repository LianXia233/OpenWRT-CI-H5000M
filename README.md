<a id="top"></a>
<div align="center">

<img src="docs/assets/readme-banner.svg" width="100%" alt="OpenWRT-CI-H5000M 双模组并行固件矩阵">

[![](https://img.shields.io/github/actions/workflow/status/LianXia233/OpenWRT-CI-H5000M/MTK-AUTO.yml?branch=main&label=MTK-AUTO&color=0EA5E9)](https://github.com/LianXia233/OpenWRT-CI-H5000M/actions/workflows/MTK-AUTO.yml) [![](https://img.shields.io/badge/%E4%BA%A7%E7%89%A9-MT5700%20%2B%20MT5700M-0EA5E9)](#matrix) [![](https://img.shields.io/badge/%E6%AF%8F%E5%91%A8%E4%B8%80-05%3A00%20CST-14B8A6)](#workflows) <br/>
[![](https://img.shields.io/badge/ImmortalWrt-owrt%20%2F%20master-6366F1)](#sources) [![](https://img.shields.io/github/license/LianXia233/OpenWRT-CI-H5000M?color=22C55E)](LICENSE) [![](https://img.shields.io/github/stars/LianXia233/OpenWRT-CI-H5000M?style=flat&color=F59E0B)](https://github.com/LianXia233/OpenWRT-CI-H5000M/stargazers)

**Hiveton H5000M 专属固件工厂：一次触发，并行产出 MT5700 与 MT5700M 两套互斥方案固件**

[📥 **GitHub Releases**](https://github.com/LianXia233/OpenWRT-CI-H5000M/releases) · [🌐 **在线固件门户**](https://lianxia233.github.io/OpenWRT-CI-H5000M/) · [⚙️ **Actions 构建中心**](https://github.com/LianXia233/OpenWRT-CI-H5000M/actions) · [📋 **更新日志**](CHANGELOG.md)

[核心亮点](#overview) · [双模组矩阵](#matrix) · [方案对比](#stacks) · [刷机指南](#quickstart) · [在线升级](#ota) · [工作流](#workflows) · [出厂默认](#defaults) · [二次定制](#customize) · [常见问题](#faq)

</div>

---

## <a id="overview"></a>✨ 核心亮点

- **专注一块硬件，做深两套软件栈**：专为 Hiveton H5000M 5G CPE（MediaTek MT7987A Filogic + 鼎桥 MT5700M 蜂窝模组）定制。板载模组不变，每次构建按软件栈拆分为 **`MT5700`**（新一代 Rust/Tokio 方案）与 **`MT5700M`**（经典 C/Shell 方案）两个并行任务。
- **双路独立发布，单路失败不连坐**：两个构建作业矩阵级并行且 `fail-fast: false`，各自拥有独立 Release Tag、产物前缀与发布后清理分组；两套固件在 Release 列表中分栏陈列，按需下载。
- **AT 串口互斥强保护**：两套模组插件都会独占模组 AT 串口，流水线在 `make defconfig` 之后强制检查最终 `.config` 中两个主包的数量必须严格为「1 开 1 关」，从机制上杜绝同包混编。
- **Rust 工具链开箱即用**：针对 Rust 后端使用官方 rustup 交叉编译并配合 `zig cc` 解决 C/汇编链接，风扇控制器零依赖静态 musl 自包含链接；跳过 OpenWrt 自带 `rust/host` 数小时的源码构建。
- **工业级稳定性与缓存**：工具链/ccache 与 `dl` 下载缓存按「源码 + 分支」共享前缀回退，跨模组编译共享 Rust 依赖缓存；在线升级后端 `luci-app-online-upgrade` 全机型标配。
- **丰富的周边套件**：双温感风扇调速（两套固件按栈匹配对应版本）、四模式网络热备、HomeProxy、EasyTier、Samba4 / NVMe / Btrfs、TTYD Web 终端与默认 Vantage 主题。

---

## <a id="matrix"></a>🖥️ 硬件与双模组构建矩阵

### <a id="sources"></a>源码仓库与分支映射

源码 → 分支映射集中定义在 `.github/ci-config.json` 的 `sources` 字段，无需也不能在手动触发页手填分支：

| 源码仓库 | 分支 | 用途说明 |
| :--- | :--- | :--- |
| [`VIKINGYFY/immortalwrt`](https://github.com/VIKINGYFY/immortalwrt) | `owrt` | **定时与手动构建的默认源码**（完整插件源与定制优化） |
| [`immortalwrt/immortalwrt`](https://github.com/immortalwrt/immortalwrt) | `master` | ImmortalWrt 官方主线，可在手动构建时选择 |

### 一次触发 = 2 个独立固件产物

本仓库只有 1 个顶层编译配置 `MEDIATEK-WIFI-YES`，而 `ci-config.json` 中的 `modems` 数组声明了 `["MT5700", "MT5700M"]`：

- `MTK-AUTO` 与 `WRT-BUILD` 都会由 `ci_config.py` 将模组列表展开为 `CONFIG × MODEM` 矩阵（即 1 × 2 = **2 个并行作业**）。
- **手动构建同样固定双产出**：手动 `WRT-BUILD` 页面没有单独的模组下拉框，选定源码后会自动同时编译 `MT5700` 与 `MT5700M` 两套。
- 每个产物对应**各自独立的 Release Tag 与资产文件名**，互不影响清理与 OTA 追踪：

| 展开构建目标 | 产物固件名示例（真实 Releases 资产） | Release Tag 格式 | 默认源码下 Tag 前缀 |
| :--- | :--- | :--- | :--- |
| `MEDIATEK-WIFI-YES · MT5700` | `H5000M-MT5700-aarch64-26.12.21-sysupgrade.bin` | `<CONFIG>-<owner>-<分支>-MT5700-<YY.MM.DD-HH.MM.SS>` | `MEDIATEK-WIFI-YES-VIKINGYFY-owrt-MT5700-` |
| `MEDIATEK-WIFI-YES · MT5700M` | `H5000M-MT5700M-aarch64-26.12.21-sysupgrade.bin` | `<CONFIG>-<owner>-<分支>-MT5700M-<YY.MM.DD-HH.MM.SS>` | `MEDIATEK-WIFI-YES-VIKINGYFY-owrt-MT5700M-` |

> [!NOTE]
> `WRT_MODEL`（产物名中的 `H5000M`）不是硬编码，而是打包脚本从目标设备 Makefile 的 `DEVICE_MODEL` 字段解析得到（解析失败才回退 OpenWrt 内部设备名），因此产物名与目标板型定义始终保持一致。

---

## <a id="stacks"></a>📡 MT5700 与 MT5700M 两套方案对比

| 对比维度 | **MT5700** 固件（新方案） | **MT5700M** 固件（经典方案） |
| :--- | :--- | :--- |
| 模组管理插件 | [`LianXia233/luci-app-mt5700`](https://github.com/LianXia233/luci-app-mt5700) | [`FAN789/luci-app-mt5700m`](https://github.com/FAN789/luci-app-mt5700m) |
| 后端架构 | 单包内融合 LuCI 前端 + **Rust/Tokio** 守护进程 `mt5700d` | C 语言传输层 `mt5700m-transport` + Shell 守护/管理脚本 + `mt5700m` rpcd |
| 功能特征 | 多控制台集中管理、聊天式短信交互、归档与连接状态监控等（详见上游仓库） | 状态大屏、基于 `sms-tool_q` 的短信链路、成熟稳定的经典 AT 指令交互 |
| 风扇温控插件 | `LianXia233/luci-app-h5000m-fancontrol` **v3.x Rust 重写版** | `FAN789/luci-app-h5000m-fancontrol` **v2.1.1 原版纯 Shell** |
| 温控实现细节 | 静态 musl 可执行文件（`rust-lld` 自包含链接），SIGHUP 热加载曲线，每 30s 经本地 RPC 汇总模组多路温感写入温度缓存 | 由 `mt5700m-manager` 轮询模组温度并写入缓存，原版 Shell 阶梯 PWM 调速 |
| CI 编译流水线差异 | 执行 `mt5700d` 与风扇控制器的宿主单测 + Rust 交叉编译并注入预编译二进制 | **跳过**上述 Rust 后端交叉编译步骤；改为运行插件完整冒烟测试（USB 识别、温度缓存、热插拔防抖、流量统计、C 传输程序编译测试、LuCI JS 语法与 i18n 检查） |
| 叠加配置片段 | `Config/MT5700.txt`（含 `luci-app-mt5700` 与中文语言包） | `Config/MT5700M.txt`（含 `luci-app-mt5700m`、中文语言包与 `flock`） |

### 两套固件共有的周边能力

- **四模式网络热备** `luci-app-h5000m-netmode`（`FAN789` 出品）：支持 `wan_first`（有线优先）、`modem_first`（5G 优先）、`wan_only`（仅 WAN）、`modem_only`（仅 5G），动态调整默认路由 metric，实现有线与蜂窝备份切换。
- **网络与安全加速**：默认内置 HomeProxy、EasyTier 异地组网、`kmod-cryptodev` / `kmod-tls` 硬件加解密模块，支持丰富的 USB 网卡（含多款 Fibocom/Quectel/Huawei 驱动）与 FullCone 转发。
- **存储与系统工具**：NVMe / SATA / Btrfs / Samba4 / mini-diskmanager 磁盘工具、自动重启（`luci-app-autoreboot`）、TTYD Web 终端及中文语言包。

> [!CAUTION]
> **严禁在刷机后跨版本手动混装另一套模组插件！**
> 两套插件的守护进程（`mt5700d` 与 `mt5700m-transport`）都会独占 H5000M 模组的主控 AT 串口。流水线已经在 `defconfig` 阶段强制拦截同包编译（也会拦截你在 `WRT_PACKAGE` 里手动追加另一套主包的行为），但无法阻止你在刷好的系统里手动 `opkg`/`apk` 安装另一套插件。
> 想体验另一套方案，请直接下载另一个 Release 的完整固件重刷（建议不保留配置），不要在同一系统中并存安装。

---

## <a id="quickstart"></a>🚀 下载与刷机指南

### 1. 选择适合你的固件

- 希望体验**现代化 Rust 插件架构、丰富管理控制台与新版风扇曲线控制** → 下载文件名含 **`MT5700-aarch64`** 的固件。
- 偏好**经典 `mt5700m` 界面、`sms-tool_q` 短信链路或纯 Shell 温控** → 下载文件名含 **`MT5700M-aarch64`** 的固件。

文件名规则（v2.7）：

```text
<机型型号>-<模组方案>-<架构>-<YY.MM.DD>-<镜像类型>.<扩展名>
# 例如：H5000M-MT5700-aarch64-26.12.21-sysupgrade.bin
#       H5000M-MT5700M-aarch64-26.12.21-sysupgrade.bin
```

打包脚本只保留可直接刷写的完整固件（`sysupgrade` / `factory` / `combined` 等白名单后缀，另支持校验 `.itb`），过滤 `manifest`、`buildinfo`、内核与根文件系统散件；若同一镜像类型匹配到多个文件会主动报错拒绝发布，避免互相覆盖。

### 2. 校验 SHA256

每个 Release 的正文下方均带有 `### 固件校验（SHA256）` 标准代码块（**不单独上传 `.sha256` 附件**）。下载后核对：

```bash
# 将 Release 正文里的 sha256sum 行保存为 SHA256SUMS 后执行：
sha256sum -c SHA256SUMS
# 或直接查看单个文件哈希并肉眼比对：
sha256sum H5000M-MT5700-aarch64-26.12.21-sysupgrade.bin
```

### 3. 刷写系统

1. 在 [Releases](https://github.com/LianXia233/OpenWRT-CI-H5000M/releases) 或[在线固件门户](https://lianxia233.github.io/OpenWRT-CI-H5000M/)找到目标方案的 `*-sysupgrade.bin`。
2. 原系统已运行 OpenWrt / ImmortalWrt：进入后台 **「系统 → 备份与升级 → 刷写新的固件」** 上传 `sysupgrade` 包。
3. 首次刷机或从其他模组方案切换：**建议取消勾选「保留配置」（不保留配置刷机）**，避免旧接口/插件残留配置冲突；救砖场景可使用 U-Boot Web 恢复页面上传刷入。
4. 等待 2～3 分钟设备自动重启（切勿断电），连接 `OWRT` Wi-Fi 或 LAN 口访问 `http://192.168.10.1`。

> [!NOTE]
> **关于 Wi-Fi 默认世代模式**：H5000M 的无线硬件支持 Wi-Fi 7（802.11be），但 `Config/OWRT-DEFAULT.txt` 当前预设 `WIFI_2G_MODE=AX`、`WIFI_5G_MODE=AX`，因此出厂 `htmode` 默认为 **`HE40` / `HE160`（802.11ax）**。如需默认开启 `EHT`（BE 模式），可登录后台无线设置手动修改，或将 `OWRT-DEFAULT.txt` 中对应值改为 `BE` 后重新构建（`Settings.sh` 已支持 `AX → HE`、`BE → EHT` 自动映射）。

---

## <a id="ota"></a>🔄 在线升级（OTA）规则说明

固件预装 [`luci-app-online-upgrade`](https://github.com/LianXia233/luci-app-online-upgrade)（Rust 后端），首次开机即按当前固件的模组方案与源码分支自动锁定正确的升级源，无需手动改仓库地址。

### v2.7 解耦式匹配规则

构建期由 `Scripts/OnlineUpgradePreset.sh` 生成 `/etc/config/online-upgrade`（11 个 UCI `option`）：

- **`tag = 'latest'` + `tag_rule`**：不再使用旧的 `tag = 'latest@...'` 混合写法，而是将追踪模式（`latest`）与 Tag 过滤正则（`tag_rule`）拆开。
  - `tag_rule` 精确锚定到 `<配置>-<源码owner>-<分支>-<模组>-`（模组后带连字符，保证 `MT5700` 永远不会误匹配 `MT5700M`）。
  - 即使同一仓库同时存在多个配置或不同源码分支的 Release，设备也只会看到自己那条「配置 + 源码 + 分支 + 模组」发布线上的新版本。
- **`firmware_pattern`**：精确匹配 `^H5000M-<模组>-aarch64-[0-9.]+-sysupgrade\.bin$`，既锁定点分日期资产命名，又携带 `aarch64` 架构信息供插件兼容性判断。
- **`firmware-version` 版本标记**：额外注入 `/etc/online-upgrade/firmware-version`（含 `DEVICE='H5000M'`、`ARCH`、`BUILD_TIME`、`BUILD_SEQ`、`VERSION='YY.MM.DD'`），插件优先读取 `VERSION` 字段作为本机固件版本，版本比较直接对应点分日期（不再像早期无日期资产名固件那样回退读取 Tag 末尾的编译时分秒 `HH.MM.SS`）。
- **SHA256 自动核验**：`expected_sha256` 默认留空，升级时自动从目标 Release 正文的 `sha256sum` 表格中按文件名提取哈希进行校验。

### 两套固件的默认预设（以默认源码 `VIKINGYFY/owrt` 为例）

| 模组方案 | `tag` | `tag_rule` | `firmware_pattern` |
| :--- | :--- | :--- | :--- |
| **MT5700** | `latest` | `^MEDIATEK-WIFI-YES-VIKINGYFY-owrt-MT5700-` | `^H5000M-MT5700-aarch64-[0-9.]+-sysupgrade\.bin$` |
| **MT5700M** | `latest` | `^MEDIATEK-WIFI-YES-VIKINGYFY-owrt-MT5700M-` | `^H5000M-MT5700M-aarch64-[0-9.]+-sysupgrade\.bin$` |

> 若手动用官方主线 `immortalwrt/immortalwrt`（`master` 分支）构建，则 `tag_rule` 自动变为 `^MEDIATEK-WIFI-YES-immortalwrt-master-MT5700(M)-`。

<details>
<summary><strong>📄 展开查看：全部 11 个 UCI 预设项默认值</strong></summary>

除上表的 `tag`、`tag_rule`、`firmware_pattern` 外，其余 8 个选项为：

| UCI 键 | 默认值 | 说明 |
| :--- | :--- | :--- |
| `repo` | `LianXia233/OpenWRT-CI-H5000M` | 升级源仓库（可用环境变量 `ONLINE_UPGRADE_SOURCE_REPO` 覆盖） |
| `min_size_mb` | `15` | 最小体积阈值，过滤异常小文件 |
| `proxy` | `https://gh.acg2.mom/` | 默认 GitHub 下载加速代理前缀 |
| `expected_sha256` | `''` | 留空则读取 Release 正文的 SHA256 表 |
| `dl_workers` | `6` | 多线程分块下载并发数 |
| `dl_chunk_mb` | `4` | 单分块大小（MB） |
| `dl_stall_sec` | `30` | 下载停滞超时阈值（秒） |
| `dl_retries` | `3` | 失败自动重试次数 |

未写入上游当前代码未读取的 `enabled` / `keep_config` / `last_upgrade_version` 键；插件自带的 `/lib/upgrade/keep.d` 条目会在刷机升级时保留用户对配置所做的修改。

</details>

> [!IMPORTANT]
> **早期旧固件升级过渡**
> 早期版本（未带架构段 `aarch64` 与点分日期命名的时期）出厂固化的 `firmware_pattern` 形如 `^H5000M-MT5700-[0-9]+-sysupgrade\.bin$`（无 `aarch64` 段、无点号），且 `tag` 使用旧版 `latest@...` 写法，匹配不到现在的 Release 资产。处理办法：
> - **方式 A（推荐省心）**：手动下载对应模组方案的 `*-sysupgrade.bin` 重刷一次新版固件，之后永久恢复在线升级。
> - **方式 B（SSH 免下载修改）**：登录设备 SSH 执行（以 `MT5700` 默认源码线为例，`MT5700M` 请把两处模组名对应替换）：
>   ```sh
>   uci set online-upgrade.settings.tag='latest'
>   uci set online-upgrade.settings.tag_rule='^MEDIATEK-WIFI-YES-VIKINGYFY-owrt-MT5700-'
>   uci set online-upgrade.settings.firmware_pattern='^H5000M-MT5700-aarch64-[0-9.]+-sysupgrade\.bin$'
>   uci commit online-upgrade
>   ```
>   然后在 LuCI「系统 → 在线升级」重新检查更新即可。

---

## <a id="workflows"></a>⚙️ 工作流与自动化调度

下表 cron 均已换算为**北京时间（UTC+8）**：

| 工作流 | 触发条件（北京时间） | 输入参数与默认值 | 职责与行为 |
| :--- | :--- | :--- | :--- |
| `MTK-AUTO.yml` | **每周一 05:00**（`0 21 * * 0`）+ 手动 | `PACKAGE`（多行追加）、`TEST`（默认 `false`） | 通过 `ci_config.py matrix` 展开 `配置 × 模组` 矩阵，按默认源码 `VIKINGYFY/owrt` 并行构建 `MT5700` 与 `MT5700M` |
| `WRT-BUILD.yml` | 仅手动 | `CONFIG`（固定 `MEDIATEK-WIFI-YES`）、`SOURCE`（默认 `VIKINGYFY/immortalwrt`，可选 `immortalwrt/immortalwrt`）、`PACKAGE`、`TEST`（默认 `false`） | 校验源码后固定以矩阵并行编译两套模组固件，无模组单选框、无手动分支输入 |
| `WRT-CORE.yml` | **仅 `workflow_call`**（不可在 Actions 页单独手动运行） | 含 `WRT_MODEM`（默认 `MT5700`）在内的完整编译参数 | 核心编译流水线：环境初始化、包源准备、冒烟测试、Rust 预编译、固件编译、打包发布与分组清理 |
| `Auto-Clean.yml` | **每天 05:00**（`0 21 * * *`）+ 手动 | `clean_releases`（默认 `true`）、`keep_latest_per_device`（默认 `false`） | 定时仅清理 30 天前的 Actions 运行记录；Release 清理只在手动触发且勾选 `clean_releases` 时执行 |
| `Cache-Clean.yml` | **每周一 04:00**（`0 20 * * 0`）+ 手动 | `mode`：`keep-latest`（默认）/ `all` | 每周一凌晨自动整理缓存（每个前缀保留最新一份）；手动可选 `all` 清空全部缓存 |

> [!CAUTION]
> **手动触发 `Auto-Clean` 默认会删除全部历史固件！**
> 手动运行页面中 `clean_releases` 默认勾选、`keep_latest_per_device` 默认不勾选，直接点「Run workflow」会执行 `clean-old-releases.sh --all` 并删除远端 Tag。
> - 只想清日志：手动触发前**取消勾选** `clean_releases`。
> - 只想每组留最新版：手动触发时**同时勾选** `clean_releases` 和 `keep_latest_per_device`。
> - 日常定时与编译流水线都很安全：定时构建发布成功后，只按「`<WRT_CONFIG>-<WRT_INFO>-<WRT_BRANCH>-<WRT_MODEM>-`」前缀删除同组旧 Release 并保留本次 Tag（即 `MT5700` 的清理绝不影响 `MT5700M`），且编译失败时旧固件原样保留。

<details>
<summary><strong>🧱 展开查看：单次构建内部流水线亮点</strong></summary>

1. **运行环境与依赖**：`ubuntu-26.04` Runner；`.github/scripts/patch-init-env.py` 解决上游环境脚本仅识别 `noble` 的问题；`fluxdown-download` 多线程加速源码包下载；`select-apt-mirror.sh` 优选镜像源。
2. **插件源码导入与检查**：导入 `luci-app-online-upgrade`（`Scripts/Packages-OnlineUpgrade.sh`，clone 后校验 `luci.mk`、Cargo release profile 与守卫脚本路径一致性，统一 LF 行尾）；`Packages.sh` 拉取插件与风扇控制源，并记录模组插件版本元数据；风扇 LuCI 视图文件按 `menu.d` 声明的 `action.path` 动态解析校验（兼容上游 v3.5.0 起的版本化视图文件名，如 `fancontrol-3_5_0.js`）；清理 CRLF 行尾防 Shell 执行报错。
3. **前置冒烟测试（编译固件前先跑插件测试）**：
   - MT5700M 分支执行插件 Shell/JS/i18n 检查与 `mt5700m-transport` C 程序单元测试。
   - MT5700 分支检查新版风扇插件与 `luci-app-mt5700` 包结构（风扇视图同样按 `menu.d` 解析），随后用宿主 rustup 跑风扇 Rust 单元测试（安全关键组件测试通过后才交叉编译）。
4. **Rust 预编译**：安装官方 `rustup` stable 与 `aarch64-unknown-linux-musl` target，并用 PyPI 官方包 `ziglang==0.13.0` 封装交叉链接器 `zig-cc` / `zig-ar`（包装脚本剥离 `--target=` 以及 `--fix-cortex-a53-843419` / `-mfix-cortex-a53-843419` 等 zig 不识别的参数，兼容 rustc 1.101 起的 `-mfix-` 形式）：
   - `MT5700` 固件：编译零依赖风扇控制器（`rust-lld` 静态 musl 链接）和含 `ring` C 依赖的 `mt5700d`（`zig cc` 提供 musl libc 链接），生成 ELF 架构、静态段与体积自检后注入包 `prebuilt/`。
   - **两套固件都会编译**：`online-upgrade` Rust 后端按各自 `.config` 目标架构交叉编译并校验落盘路径。
5. **配置与防错校验**：合并 `Config/<WRT_CONFIG>.txt` + `GENERAL.txt` + `MT5700.txt`（或 `MT5700M.txt`）→ `Settings.sh` 生成无线默认值与 OTA 预设 → 写入并核验 `firmware-version` → 校验目标设备符号未回退 `DEFAULT_PROFILE` → `make defconfig` → 强校验 `luci-app-mt5700` 与 `luci-app-mt5700m` 必须严格二选一且数量与 `WRT_MODEM` 一致。
6. **缓存复用**：工具链/ccache 缓存 key 绑定目标平台+源码+分支并支持前缀回退（不绑定 commit hash，上游小更新也能命中工具链缓存）；Rust cargo 缓存键刻意不含 `WRT_MODEM`，让两套固件共享同一 target 三元组的依赖编译产物。

</details>

---

## <a id="defaults"></a>🎛️ 出厂默认参数

| 项目 | 默认值 | 说明 |
| :--- | :--- | :--- |
| LAN 管理地址 | `192.168.10.1` | 刷机后通过此 IP 访问 LuCI |
| 后台账号 / 密码 | `root` / **无密码** | 建议首次登录后立即修改密码 |
| 主机名 | `OWRT` | 定义于 `Config/OWRT-DEFAULT.txt` |
| 默认主题 | **Vantage**（同时预装 Aurora 主题） | 通过 `40-luci-default-theme` uci-defaults 脚本只播种一次默认主题，保留用户后续更改 |
| Wi-Fi SSID / 密码 | `OWRT` / `12345678` | WPA/WPA2 混合加密（`psk-mixed`），国家码 `CN` |
| Wi-Fi 频宽与世代 | `HE40`（2.4G）/ `HE160`（5G） | 由 `WIFI_2G_MODE=AX` / `WIFI_5G_MODE=AX` 决定；硬件支持 Wi-Fi 7，改 `BE` 即输出 `EHT40`/`EHT160` |
| 时区 | `CST-8`（`Asia/Shanghai`） | 所有构建日期、Tag 时间戳均使用北京时间口径 |
| 默认 NTP 服务器 | `ntp.tencent.com`、`time.cloudflare.com`、`ntp.aliyun.com` | 替换上游与 DHCP 默认 NTP 列表，保证国内校时稳定 |

> 手动触发界面（`WRT-BUILD`）不直接提供 IP、SSID、密码输入框——如需修改出厂无线/网络参数，请编辑 `Config/OWRT-DEFAULT.txt` 后再触发构建（详见[二次定制文档](docs/customization.md)）。

---

## <a id="customize"></a>🛠️ 二次定制与 Fork 构建

1. **Fork 后启用 Actions**：进入仓库 `Actions` 标签页启用工作流。工作流内置 `permissions: contents: write, actions: write`，直接用内置 `GITHUB_TOKEN` 发布 Release，无需额外配置 Token。
2. **改默认 Wi-Fi / IP / 主题**：编辑 `Config/OWRT-DEFAULT.txt`（例如将 `WIFI_2G_MODE` 和 `WIFI_5G_MODE` 改为 `BE` 启用默认 Wi-Fi 7 EHT 模式）。
3. **追加第三方插件**：
   - 临时试验：在 `WRT-BUILD` 或 `MTK-AUTO` 的 `PACKAGE` 输入框换行填写 `CONFIG_PACKAGE_xxx=y`（`Packages.sh` 已预拉取 OpenClash、PassWall/PassWall2、Nikki/Momo、MosDNS、Tailscale、VNT 等常用源，追加对应包名即可）。
   - 长期生效：改 `Config/GENERAL.txt`（两套固件共享）或 `Config/MT5700.txt` / `Config/MT5700M.txt`（单套方案专属）。
   - **红线提醒**：不要在 `PACKAGE` 中追加另一套模组主包（例如 MT5700 流水线中追加 `CONFIG_PACKAGE_luci-app-mt5700m=y`），`defconfig` 后的互斥断言会直接报错终止编译（这是保护机制）。
4. **调整自动构建源码**：改 `.github/ci-config.json` 中对应 config 的 `source` 字段（如改为 `immortalwrt/immortalwrt`），定时矩阵会自动读取新默认源，无需修改任何工作流 YAML。
5. **FullCone 内核差异自动适配**：`VIKINGYFY/immortalwrt` 使用内置 `fullconenat-sonic` 方案而没有 `kmod-nft-fullcone` 独立包，`Settings.sh` 会自动检测并移除不存在的包请求，官方主线与定制源均可顺畅通过 `defconfig`。

> 深入开发指南见 **[docs/customization.md](docs/customization.md)**，流水线架构与 Rust 交叉编译细节见 **[docs/build-system.md](docs/build-system.md)**。

---

## <a id="structure"></a>📂 仓库结构导览

```text
OpenWRT-CI-H5000M/
├── .github/
│   ├── ci-config.json          # 唯一 CI 配置源：sources、modems 列表、配置元数据、时区/NTP
│   ├── scripts/                # CI 通用脚本（ci_config.py、package-firmware.sh、清理与缓存脚本等）
│   └── workflows/
│       ├── MTK-AUTO.yml        # 每周一定时构建 配置 × 模组 矩阵
│       ├── WRT-BUILD.yml       # 手动构建（固定并行产出 MT5700 + MT5700M）
│       ├── WRT-CORE.yml        # 可复用核心流水线（workflow_call）
│       ├── Auto-Clean.yml      # 每日清理 30 天前运行记录 / 手动维护 Releases
│       └── Cache-Clean.yml     # 每周一清理缓存（保留最新）/ 手动彻底清空
├── Config/
│   ├── OWRT-DEFAULT.txt        # 出厂 IP/SSID/主题/频宽/时区/NTP 变量
│   ├── GENERAL.txt             # 两套固件共享的软件包与内核模块
│   ├── MEDIATEK-WIFI-YES.txt   # H5000M 目标设备 profile 与平台包
│   ├── MT5700.txt              # MT5700 新栈插件开关
│   └── MT5700M.txt             # MT5700M 经典栈插件开关
├── Scripts/
│   ├── Packages.sh             # 包拉取、按 WRT_MODEM 选择风扇源、注入预编译包规则
│   ├── Packages-OnlineUpgrade.sh # 在线升级包导入与断言
│   ├── Settings.sh             # 无线参数生成、主题种子、调用 OTA 预设脚本
│   ├── OnlineUpgradePreset.sh  # v2.7 tag/tag_rule/firmware_pattern 与 firmware-version 生成
│   ├── Handles.sh / VerifyWireless.sh / patch-system-defaults.py / patches/
├── index.html + assets/        # GitHub Pages 在线固件门户
├── docs/                       # 专题文档与定制横幅
├── CHANGELOG.md                # 版本变更记录
└── LICENSE                     # MIT License
```

### 在线固件门户

门户地址：**<https://lianxia233.github.io/OpenWRT-CI-H5000M/>**（基于根目录 `index.html` 与 `assets/` 构建，当前已启用 HTTPS）。

- 模组筛选与展示：浏览器端直接请求 GitHub Releases API（拉取最近 100 个 Release，带会话缓存与失败回退卡片），精确识别 `MT5700` 与 `MT5700M` 归属（不会把 `MT5700M` 误判为 `MT5700`），支持模组筛选、关键词搜索与空结果一键重置。自动将 `*-sysupgrade.bin` 标记为「主固件」突出展示，支持正文 SHA256 一键复制与完整发布说明折叠查看。
- 下载与加速工具：内置 ACG2 加速代理（`gh.acg2.mom`）/ GitHub 原链直连切换、复制下载直链，以及通用 GitHub 链接加速工具（自动剥离重复加速前缀、实时预览加速地址、回车或按钮跳转、复制完整链接或前缀）。资产解析同时支持 v2.7 `<架构>-<YY.MM.DD>` 与旧版 `YYYYMMDD` 命名。
- 壁纸与外观：两张原远程壁纸 URL（`window.WALLPAPERS`）原样保留；三档白底外观预设切换时同步滑块位置与数值标签，自定义模糊度/不透明度自动记忆；提供纯享壁纸模式（ESC 退出）并修复点击面板外或按钮图标时的关闭逻辑。
- 视觉与移动端：浅色毛玻璃视觉、双栏首屏、吸顶导航、阅读进度条、章节高亮与返回顶部；各区块顺序与导航一致。360px / 390px 窄屏下长标签自动折行（避免撑大移动布局视口导致固定按钮偏移）、对比表横向滚动、菜单与壁纸面板不越界。根目录含 `.nojekyll` 直接静态分发。
- 维护约束：HTML / CSS / JS 与 Markdown 强制 LF 行尾、无 UTF-8 BOM；不得替换 `window.WALLPAPERS` 中的两张原远程壁纸地址。

---

## <a id="faq"></a>❓ 常见问题（FAQ）

<details>
<summary><strong>MT5700 和 MT5700M 固件到底刷哪个？模组硬件不是同一个吗？</strong></summary>

是的，两块固件面向的是同一块 H5000M 主板上的同一颗鼎桥 MT5700M 硬件模组，区别纯粹是**软件驱动/管理栈实现路线**：

- 刷 **`MT5700` 固件**：使用社区新一代 Rust/Tokio 后端 `mt5700d`（LianXia233 维护）和 Rust 版风扇控制器，适合喜欢新架构、多功能控制台的玩家。
- 刷 **`MT5700M` 固件**：使用 FAN789 经典 `luci-app-mt5700m`（C 传输层 + Shell 管理）和原版 Shell 风扇插件，适合偏好经典稳定界面与 `sms-tool_q` 的用户。

两套固件互斥使用，不要在一个系统里同时装两个主插件。
</details>

<details>
<summary><strong>为什么 Releases 页面只看到一个 Release 或者只有其中一套？</strong></summary>

MT5700 与 MT5700M 是**两个独立并行作业、各自创建独立 Release** 的（Tag 末尾分别带 `MT5700` / `MT5700M`）。如果某次构建其中一套失败或仍在编译中，另一套不会受影响（`fail-fast: false`），因此列表里可能先出现一个、后补齐另一个；也可能某组旧版本刚被同组新版本发布后的清理步骤移除。可以点进仓库 Actions 对应批次查看两个作业的具体状态。
</details>

<details>
<summary><strong>我已经在跑旧固件，用「在线升级」找不到新版怎么办？</strong></summary>

这是 v2.7 命名规则升级带来的过渡期现象：旧固件里的 `firmware_pattern` 缺少 `-aarch64-` 架构段且 `tag` 使用旧的 `latest@...` 写法。请按[上文「早期旧固件升级过渡」](#ota)手动重刷一次新固件，或通过 SSH 更新三条 UCI 配置即可恢复一键 OTA。新刷的固件已内置 `firmware-version` 版本标记与点分日期资产名，后续版本号也能准确显示编译日期。
</details>

<details>
<summary><strong>手动触发 WRT-BUILD 可以只编译 MT5700 一套吗？</strong></summary>

当前 `WRT-BUILD.yml` 固定将 `modems` 全量展开为矩阵（`CONFIG × [MT5700, MT5700M]`），界面不提供单模组选择（`MTK-AUTO` 同样如此）。如果你只想快速编译一套，最简单的办法是在 Fork 仓库的 `.github/ci-config.json` 中，把 `modems` 数组临时改为只保留一个模组名（如 `["MT5700"]` 或 `["MT5700M"]`），这样定时与手动矩阵都会只展开为这一套。
</details>

<details>
<summary><strong>刷机后无线默认是 Wi-Fi 6 而不是 Wi-Fi 7 吗？</strong></summary>

当前 `Config/OWRT-DEFAULT.txt` 出厂预设为 `WIFI_2G_MODE=AX` / `WIFI_5G_MODE=AX`，所以默认 `htmode` 是 `HE40` / `HE160`（802.11ax）。硬件支持 802.11be（Wi-Fi 7），你可以登录 LuCI「网络 → 无线」手动切换模式/频宽，或在源码 `Config/OWRT-DEFAULT.txt` 中把模式改为 `BE` 重新编译，让出厂即默认 `EHT40` / `EHT160`。
</details>

---

## <a id="ecosystem"></a>🌐 仓库生态与鸣谢

### 同一维护者的固件 CI 矩阵

| 仓库 | 定位与适用人群 |
| :--- | :--- |
| **[OpenWRT-CI](https://github.com/LianXia233/OpenWRT-CI)** | 通用机型与多模组生态综合编译仓库（H5000M / AP3000M / FM350-GL / x86_64 等） |
| **[H5000M-CI-Qmodem](https://github.com/LianXia233/H5000M-CI-Qmodem)** | H5000M / AP3000M / x86_64 × QModem Next / 经典 QModem / Modem Pro 三种方案矩阵（适合多设备与 QModem 用户） |
| **[OpenWRT-CI-H5000M](https://github.com/LianXia233/OpenWRT-CI-H5000M)**（当前仓库） | 专注 H5000M 单机型，每次并行产出 `MT5700` 与 `MT5700M` 两套互斥固件 |

### 鸣谢

- **[ImmortalWrt](https://github.com/immortalwrt/immortalwrt)** 开源社区：强大的固件底包与软件包生态
- **[VIKINGYFY](https://github.com/VIKINGYFY)**：编译架构参考与高质量 `owrt` 源码分支
- **[FAN789](https://github.com/FAN789)**：`luci-app-mt5700m`、原版风扇温控与网络模式切换插件
- **[LianXia233](https://github.com/LianXia233)**：`luci-app-mt5700` Rust 新栈、`luci-app-online-upgrade` 与自动化流水线维护
- 本仓库脚本与配置基于 [MIT License](LICENSE) 开源（各上游独立插件遵循其各自许可证）。

<div align="center">

---

**如果本项目对你有帮助，欢迎点亮 ⭐ Star 支持持续更新！**

[返回顶部](#top) · [Releases 下载](https://github.com/LianXia233/OpenWRT-CI-H5000M/releases) · [提交 Issue](https://github.com/LianXia233/OpenWRT-CI-H5000M/issues)

</div>
