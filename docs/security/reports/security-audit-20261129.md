# 剪辑助手安全审核报告

- 审核日期：2026-11-29（Pacific/Auckland）
- 审核对象：当前工作区源码、依赖清单/锁文件、构建和打包脚本，以及同一源码提交 `d771b8346724beede78fbb3ec302eb169b18d2ff` 的 Windows 与 macOS GitHub Actions 构建工件
- 状态：代码审查、Windows/macOS 自动化测试与打包均已完成。Windows run `46187696317` 和 Apple Silicon macOS run `46187696290` 均在提交 `d771b8346724beede78fbb3ec302eb169b18d2ff` 上成功；两平台发布包的 SHA-256 已逐项核验。macOS 的 WKWebView、钥匙串和导出流程未在实体 Mac 上人工验收；本报告不是绝对安全或实机兼容证明

## 1. 项目概况与范围

项目是以 Python 3.14/Tkinter、Node.js 22、原生 HTML/CSS/JavaScript 和少量 C#/.NET Framework 构成的桌面剪辑/下载应用。Windows 使用 WinForms/WebView2 宿主、FFmpeg、MLT、ONNX Runtime GPU、DeepFilterNet 和 sherpa-onnx；macOS 使用 Apple Silicon 原生宿主、WKWebView、Keychain Helper 与对应媒体运行时。源码约 298 个项目文件；本次阅读了源码、测试、文档、PowerShell 打包脚本、Python requirements、Node package/lock、MLT staging 与安装包生成脚本，并核验本次 Windows ZIP 和 macOS ZIP/DMG。

代码审查重点覆盖本地 HTTP/RPC 服务、WebView 消息桥、上传与素材路径、项目数据读写、压缩包解压、子进程调用、凭据持久化、依赖和发布脚本。两个 GitHub Actions 工作流权限均为 `contents: read`，第三方 Actions 固定到完整提交 SHA。多轮 CI 暴露并修复了 Rust 依赖/feature 检查、许可证路径、macOS 路径别名、字体发现、FFmpeg 定位和 Windows 时间戳造成便携包未上传等问题；最新两平台工作流均通过。二进制模型、媒体运行库及第三方打包组件只检查了来源/打包路径与完整性，未对每个二进制做反汇编或模糊测试。

### 直接依赖及本地版本

| 生态 | 直接依赖 | 清单约束 / 本地 Windows 环境版本 |
|---|---|---|
| Python | yt-dlp | `2026.7.4` / `2026.7.4` |
| Python | gdown | `6.4.1` / `6.4.1` |
| Python | Pillow | `13.0.0` / `13.0.0` |
| Python | NumPy | `2.5.4` / `2.5.4` |
| Python | onnxruntime-gpu（Windows） | `1.31.1` / `1.31.1` |
| Python | onnxruntime（macOS） | `1.31.1` / 未安装于 Windows venv |
| Python | tkinterdnd2 | `0.6.3` / `0.6.3` |
| Python | PyInstaller | `6.22.3` / `6.22.3` |
| Python | pythonnet（Windows） | `3.1.0` / `3.1.0` |
| Python | pyobjc-framework-Cocoa（macOS） | `13.0` / 未安装于 Windows venv |
| Python | pyobjc-framework-WebKit（macOS） | `13.0` / 未安装于 Windows venv |
| Python | requests | `>=2.32.2` / `2.34.2` |
| Python | urllib3 | `>=2.8.0` / `2.8.0` |
| Python | certifi | `>=2026.10.19` / `2026.10.23` |
| Python | pycryptodomex | 未固定 / `3.24.2` |
| Python | phonenumbers | `>=9.0.40` / `9.0.43` |
| Node | node-pty | `1.1.0` / `1.1.0` |

Python venv 含 41 个已安装发行包；关键间接 Python 包包括 pythonnet/clr_loader、ONNX/CUDA 运行组件、cudnn、cublas、cufft、curand。Node 锁文件共 2 个包，间接依赖 `node-addon-api@7.1.1`。macOS 原生降噪构建固定使用 DeepFilterNet `v0.5.6`（上游提交 `978576aa8400552a4ce9730838c635aa30db5e61`）；上游 `Cargo.lock` 原始解析到 `time@0.3.28`，修复后实际解析版本为 `time@0.3.49`、`time-core@0.1.9`、`time-macros@0.2.29`、`deranged@0.5.9`。依赖解析同时更新 `proc-macro2@1.0.107`、`quote@1.0.47`、`serde@1.0.229`、`serde_derive@1.0.229`、`syn@3.0.10` 等兼容项。内置 Windows Node 为 `v22.23.5`，Undici 为 `6.29.1`。`requirements.txt` 不是锁文件，requests、urllib3、certifi、phonenumbers、pycryptodomex 等未完全固定。

PyPI 发布文件列表确认 `onnxruntime@1.31.1` 有 CPython 3.14 / macOS ARM64 wheel，`pyobjc-framework-WebKit@13.0` 有 CPython 3.14 universal2 wheel；这只确认依赖工件可获取，不代表本地 Mac 安装或应用运行已验证（[ONNX Runtime wheel](https://pypi.org/project/onnxruntime/1.31.1/)，[PyObjC WebKit wheel](https://pypi.org/project/pyobjc-framework-WebKit/13.0/)）。

## 2. 问题汇总

| 编号 | 类别 | 严重级别 | 位置 | 状态 |
|---|---|---|---|---|
| SEC-01 | 代码 / XSS | Medium | `core/editor_runtime/src/ui/scripts/01-core-state.js:1304` | 已修复 |
| SEC-02 | 发布配置 / 密钥保护 | Low | `.gitignore:5` | 已修复 |
| SEC-03 | 依赖可复现性 | Low | `requirements.txt:1` | 建议关注 |
| SEC-04 | macOS 凭据保护 | Medium | `core/editor_runtime/src/secret-store.mjs:91`、`macos/KeychainHelper.swift:1` | 建议关注：CI 构建通过，实机钥匙串读写未人工验证 |
| SEC-05 | macOS 桌面宿主 | Medium | `core/embedded_editor_macos.py:264`、`core/embedded_editor_macos.py:446` | 建议关注：Apple Silicon CI 构建/自动化检查通过，实机交互未人工验证 |
| SEC-06 | 依赖 / Rust 构建 | Medium | `scripts/build_macos.sh:66`；上游 DeepFilterNet `Cargo.lock` (`time@0.3.28`) | 已修复；最终 Apple Silicon 构建通过 |
| SEC-07 | 代码 / 凭据路径规范化 | Low | `core/editor_runtime/src/security.mjs:63` | 已修复；run 5 Apple Silicon Node 安全测试 7/7 通过 |

本次未确认 Critical 或 High 的可利用漏洞。SEC-06 对应 RustSec 公告 `RUSTSEC-2026-0009`（CVSS 6.8 Medium）：受影响 API 仅在解析不可信 RFC 2822 日期时可能造成栈耗尽；本项目 Python/JavaScript 调用路径未发现此类解析，DeepFilterNet 上游二进制内部的该函数可达性待确认。升级至 `time@0.3.49` 消除了旧版构建错误并包含公告修复。SEC-04/05 是新建 macOS 路径的发布前验证项，并非已确认的 Windows 缺陷。

## 3. 已修复问题

### SEC-01：工程目录 ID 未转义即可进入 HTML

- **风险 / 利用条件：** 若本地项目目录元数据含恶意 `id`，界面将其拼接进 `innerHTML` 属性，打开该目录后可能形成存储型 HTML/脚本注入。攻击者需要先影响本机项目目录数据。
- **级别：** Medium。
- **修复：** 将所有属性上下文中的 `item.id` 通过 HTML 转义函数输出，避免 `& < > " '` 作为标签/属性语法执行。

### SEC-02：未来误提交 `.env` 文件

- **风险 / 利用条件：** 仓库此前未统一忽略 `.env` 文件；开发者若加入含凭据的本地文件，可能误提交。
- **级别：** Low。
- **修复：** `.gitignore` 忽略 `.env` 和 `.env.*`，同时允许提交 `.env.example`。扫描没有发现仓库中的 `.env`，因此没有创建空的示例配置文件。

### SEC-04：macOS 不再以明文回写服务凭据

- **改动：** macOS 凭据改由 Keychain Helper 写入 Apple 钥匙串；凭据文件只保留不可逆路径索引。旧版 macOS 明文凭据首次读取时迁入钥匙串；Windows DPAPI 凭据不能跨设备解密时会提示重新输入，避免退回明文保存。
- **验证限制：** Apple Silicon CI 已编译并打包应用，但没有实体 Mac 上的钥匙串读写、权限提示和旧凭据迁移人工验证。

### SEC-05：macOS WebKit 桌面桥接与路径处理

- **改动：** 新增 macOS WKWebView 宿主，后端子进程使用随机会话令牌。WebKit 首次请求通过仅限原生启动请求的自定义头取得 `HttpOnly; SameSite=Strict` 会话 Cookie；Node 本地服务仍校验回环 Host、Origin、路径和会话令牌。界面消息限于本地来源；系统外链只允许用户主动点击后交给系统浏览器。
- **验证限制：** Apple Silicon CI 构建与自动化预检通过，但没有实体 Mac 上的 WKWebView 消息、Cookie、拖放、导出、退出保存握手、权限和窗口生命周期人工验证。
- **补充：** Tk 与 AppKit 共用主线程；宿主通过 Tk 定时器泵送 AppKit/WebKit 事件。该集成方式已进入 Apple Silicon 构建包，实际桌面行为仍待手工验收。

### SEC-06：DeepFilterNet 锁定的 Rust 时间库导致构建失败

- **位置 / 证据：** 上游 DeepFilterNet `v0.5.6` 的 `Cargo.lock` 锁定 `time@0.3.28`；首次 macOS CI 日志在该 crate 报 `E0282: type annotations needed for Box<_>`，随后退出 101。工作区脚本修复位于 `scripts/build_macos.sh:66`。
- **风险 / 利用条件：** `time@0.3.28` 也受 `RUSTSEC-2026-0009` 影响；攻击需要应用调用其 RFC 2822 解析 API 并处理攻击者控制的日期。当前业务代码只把 WAV 文件路径交给 DeepFilterNet CLI（`core/denoise.py:251`），未发现 RFC 2822 日期解析调用；第三方二进制的完整调用可达性待确认。
- **修复：** 在固定 DeepFilterNet 源提交之后，将单个间接依赖精确更新到 `time@0.3.49`，再用 `cargo build --locked` 构建。`0.3.49` 包含 `0.3.47` 的 RFC 2822 栈耗尽修复，且避免使用因编译器回归而被撤回的 `0.3.48`。首次构建的 E0282、第二次 `cargo tree` feature 参数错误及第三次许可证路径错误均已修复。最终 Apple Silicon run `46187696290` 在提交 `d771b8346724beede78fbb3ec302eb169b18d2ff` 上完成 Rust 构建、测试、媒体预检并成功打包。

### SEC-07：macOS 路径别名绕过凭据目录校验

- **位置 / 证据：** `core/editor_runtime/src/security.mjs:63`。第四次 CI run `46182144162` 的 Node 安全测试显示，macOS 临时目录以 `/var/folders/...` 返回、`realpath` 则解析为 `/private/var/folders/...`；原实现只规范化了目标文件路径，没有规范化 `supportRoot/secrets`，因此凭据目录拒绝测试没有抛出异常。
- **风险 / 利用条件：** 当应用支持目录通过符号链接或 macOS 路径别名传入时，文件资源检查可能把 `secrets` 下的文件当作普通素材。标准默认目录是否出现该别名取决于运行环境；通过 `CLIPASSIST_SUPPORT_ROOT` 或其它别名路径可触发，具体外部利用仍需本机 WebView/RPC 暴露条件。
- **级别：** Low。该问题只在路径别名导致比较基准不一致时触发，且请求仍受本地来源和会话令牌校验。
- **修复：** 先解析支持目录和 `secrets` 目录的真实路径，再与真实目标比较；当凭据目录尚不存在时安全返回。测试改为比较 Raster 输出目录的真实路径，避免 `/var` 与 `/private/var` 的平台差异。Windows 本地及 Apple Silicon CI 的 `node --test tests/security.test.mjs` 均 7 项通过。

## 4. 依赖漏洞核对

- 上一轮本地审计记录：`pip-audit --path .venv/Lib/site-packages` 检查 41 个发行包，未发现已知漏洞；`npm audit` 检查锁文件 2 个包，0 个已知漏洞。本轮复核时当前 Python 环境没有安装 `pip-audit`，npm audit 访问 registry 时 DNS 解析失败，因此无法在本轮独立刷新数据库；不得把本轮视作新的在线扫描结果。
- `urllib3@2.8.0` 已达到 GHSA-8988-9cw3-xx77 修复版本要求；应用当前不低于 2.8.0。
- `certifi@2026.10.23` 高于 GHSA-6q48-6c7w-9gw2 指出的修复版本。
- `yt-dlp@2026.7.4` 达到 GHSA-6v4j-43gg-vj32 修复版本；代码没有使用该公告涉及的 `--write-link` 功能。
- `gdown@6.4.1` 高于 GHSA-76hw-p97h-883f 的修复边界。
- `Pillow@13.0.0` 已包含 GHSA-78g4-xqwv-q3g8、GHSA-c6hw-5grf-ff96、GHSA-wqgw-9xfh-qf2g 对应修复。项目的转描预处理主要接收 FFmpeg 生成的 PNG；未找到依赖 `getexif` 或 Arrow API 的业务路径。
- `pycryptodomex@3.24.2` 没有在本轮工具结果中发现已知漏洞。上游未来迁移到 `pycryptodome` 时会影响导入命名，建议等上游稳定迁移说明后单独处理，不在本次擅自换包。
- 未发现停止维护或名称明显疑似仿冒的直接依赖。未完全固定的 Python 依赖降低构建复现性；目前不是已确认漏洞。

参考公告：

- [GHSA-8988-9cw3-xx77（urllib3）](https://github.com/advisories/GHSA-8988-9cw3-xx77)
- [GHSA-6q48-6c7w-9gw2（certifi）](https://github.com/certifi/python-certifi/security/advisories/GHSA-6q48-6c7w-9gw2)
- [GHSA-6v4j-43gg-vj32（yt-dlp）](https://github.com/advisories/GHSA-6v4j-43gg-vj32)
- [GHSA-76hw-p97h-883f（gdown）](https://github.com/wkentaro/gdown/security/advisories/GHSA-76hw-p97h-883f)
- [GHSA-78g4-xqwv-q3g8（Pillow）](https://github.com/advisories/GHSA-78g4-xqwv-q3g8)
- [GHSA-c6hw-5grf-ff96（Pillow）](https://github.com/advisories/GHSA-c6hw-5grf-ff96)
- [GHSA-wqgw-9xfh-qf2g（Pillow）](https://github.com/advisories/GHSA-wqgw-9xfh-qf2g)
- [RUSTSEC-2026-0009 / CVE-2026-25727（Rust `time` RFC 2822 解析栈耗尽）](https://rustsec.org/advisories/RUSTSEC-2026-0009.html)
- [`time` 上游 0.3.47 安全修复与后续版本说明](https://github.com/time-rs/time/blob/main/CHANGELOG.md#0347-2026-02-05)
- [`time` 上游 E0282 编译问题记录](https://github.com/time-rs/time/issues/693)

## 5. 代码与发布安全检查

- Node 本地服务绑定回环地址，授权请求校验精确 Host、Origin、会话令牌；RPC POST 校验 JSON 类型；响应启用 CSP、nonce、`nosniff` 与 `no-referrer`。
- 上传名会清理路径分隔符和控制字符；项目资源路径与解压路径会做包含关系校验；归档解压拒绝符号链接/特殊文件。
- WebView2 只访问本地编辑器来源；外部窗口仅由用户点击的 HTTP(S) 链接打开；消息来源固定为编辑器 origin。
- Windows 凭据用当前用户 DPAPI 保护，保护失败时不保存明文。
- MLT 下载资源按 SHA-256 核验，包脚本会重新读取 ZIP 成员、校验文件数/哈希，并拒绝打入用户数据、凭据种子和私有缓存。
- .github/workflows/build-macos.yml 使用 Apple Silicon macos-15 runner，权限为 contents: read，第三方 Actions 固定到完整提交 SHA。最终 run 46187696290 在提交 d771b8346724beede78fbb3ec302eb169b18d2ff 上通过 Python 4 项、Node 安全测试 7 项、Rust 构建、Shotcut 哈希核验及媒体预检，生成 macOS ZIP/DMG 与 SHA-256 文件。
- .github/workflows/build-windows.yml 使用 Windows windows-2025 runner，权限为 contents: read，Actions 固定到完整提交 SHA。最终 run 46187696317 在相同提交上通过媒体预检、Python 4 项、Node 安全测试 7 项、应用构建及安装/便携包校验。首次成功构建发现 runner 时间戳错位导致便携包路径与上传模式不匹配，现已统一以源码提交时间生成 Auckland 时间戳并重跑成功。
- 本次两个 Windows ZIP 各有 3,446 个成员，路径检查未发现凭据种子、用户数据、环境文件或私钥路径；两份包内版本清单的 sourceCommit 都是 `d771b8346724beede78fbb3ec302eb169b18d2ff`。macOS ZIP 有 4,181 个成员；发布清单标注 arm64，并声明不含用户数据和凭据种子。成员路径检查未发现凭据种子目录、环境变量文件、私钥或个人数据路径；唯一 PEM 文件是 certifi 的公共 CA 根证书包。此前文本扫描的两份 Windows ZIP 每包约 2,491 个文本文件，仅发现 yt-dlp 上游 extractor 中 5 个类似密钥格式的服务端常量；它们不是本项目账号凭据。未发现仓库自有 API key、访问令牌、私钥、数据库凭据、Webhook 或已跟踪 `.env`。

## 6. 构建与测试

- Windows run 46187696317（提交 `d771b8346724beede78fbb3ec302eb169b18d2ff`）成功完成完整应用构建和测试，生成 `ClipAssistant-installer-20261129-094106.zip`（SHA-256 `ef4baf9cfec30261a82b67f737562aab83d11e4c0a4b5b20ec3d616c276233aa`）与 `ClipAssistant-portable-20261129-094106.zip`（SHA-256 `d6db16ff93107ae6f7235db20f4e3bba6a9e66f184b0cd426424799bf930ada0`）。本地下载后的哈希均匹配 sidecar。打包脚本检查 ZIP 成员数量、CRC，并排除凭据种子、用户数据和本机缓存。
- macOS run 46187696290（同一提交）成功完成 Python/Node 自动化检查、DeepFilterNet Rust 构建、媒体预检和应用打包，生成 `ClipAssistant-macos-20261129-094106.zip`（SHA-256 `cbb74faf6f87f3e5bfd9308a9b9c64b0146ce4be69d0a0e4af5238129b9d00d2`）与 `ClipAssistant-macos-20261129-094106.dmg`（SHA-256 `aa531cb3fa2198eb4ce91e463dd1f64531df236df65c8383844881d9c150a504`）。本地哈希均匹配 sidecar；当前工作站无法启动 macOS GUI，因此不包含实体 Mac 人工交互验收。
- 打包日志出现可选 ONNX quantization/TensorRT DLL 缺失提示；代码没有调用 `onnxruntime.quantization` 或 TensorRT API。这些不是当前已确认的运行时漏洞。
- Apple Silicon 构建工件已通过 CI 检查，但 WKWebView 实机消息/拖放/退出握手、Keychain 凭据读写及完整导出流程仍需在真实 Mac 上人工验收；自动打包不等同于所有桌面交互已实机验证。

## 7. 剩余风险与后续建议

1. 发布前让 `requirements.txt` 采用可复现锁定策略，避免宽范围依赖在重建时静默漂移；应与项目现有构建流程一起设计，不在本次随意逐项改成猜测版本。
2. 所有曾提交或泄露过的凭据应在对应服务端作废并重新生成；删除文件或改为钥匙串存储不能撤销已泄露的凭据。本轮未发现本项目自有凭据，因此没有要求轮换某个具体密钥。
3. 在真实 Apple Silicon 设备上完成界面、Keychain、拖放、导出和降噪验收后，再将 macOS 构建视作完整兼容性验证。
