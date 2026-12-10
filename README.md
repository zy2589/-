# 剪辑助手

Windows x64 与 macOS Apple Silicon 桌面剪辑助手，用于视频下载与降噪、字幕听写和校对、多轨时间线剪辑、讲解标题卡片及视频抠图。

**当前版本：** [剪辑助手 v20261211-082936（2026-12-11）](https://github.com/zy2589/Jianjizhushou/releases/tag/v20261211-082936) · [下载 Windows/macOS 版本](https://github.com/zy2589/Jianjizhushou/releases/tag/v20261211-082936) · [文字版安全审核报告](docs/security/reports/security-audit-20261211-082936.md) · [版本说明](docs/releases/剪辑助手-20261211-082936-版本说明.md)

本版源码快照为 [v20261211-082936 tag](https://github.com/zy2589/Jianjizhushou/tree/v20261211-082936)。Windows/macOS Apple Silicon 安装包由仓库内 GitHub Actions 分别构建；完成状态、校验值与平台限制见下文。

## 下载

| 平台 | 下载包 | SHA-256 | 校验文件 |
|---|---|---|---|
| Windows x64 安装包 | [ZIP](https://github.com/zy2589/Jianjizhushou/releases/download/v20261211-082936/ClipAssistant-installer-20261211-082936.zip) | `C663F2363CEE6320D29DC663DF1F0CB325A07572E1F1B7A8AE2AC76B82673F74` | [`.sha256`](https://github.com/zy2589/Jianjizhushou/releases/download/v20261211-082936/ClipAssistant-installer-20261211-082936.zip.sha256) |
| Windows x64 便携包 | [ZIP](https://github.com/zy2589/Jianjizhushou/releases/download/v20261211-082936/ClipAssistant-portable-20261211-082936.zip) | `A42E80B9B918AB6AD665859ECD592840CD64E1B8549A70590E2C8DA72CB4DBD4` | [`.sha256`](https://github.com/zy2589/Jianjizhushou/releases/download/v20261211-082936/ClipAssistant-portable-20261211-082936.zip.sha256) |
| macOS Apple Silicon | [DMG](https://github.com/zy2589/Jianjizhushou/releases/download/v20261211-082936/ClipAssistant-macos-20261211-082936.dmg) | `49D48C70D0EF942D8326B3E08A8E31958493303AD8AB813E16F342D21DD1C225` | [`.sha256`](https://github.com/zy2589/Jianjizhushou/releases/download/v20261211-082936/ClipAssistant-macos-20261211-082936.dmg.sha256) |
| macOS Apple Silicon | [ZIP](https://github.com/zy2589/Jianjizhushou/releases/download/v20261211-082936/ClipAssistant-macos-20261211-082936.zip) | `42F79D9ACCBDC9FF31EF097AEE06FA5BEF59A87180C1D1D8CF0E0BE7DCB9B8A0` | [`.sha256`](https://github.com/zy2589/Jianjizhushou/releases/download/v20261211-082936/ClipAssistant-macos-20261211-082936.zip.sha256) |

SHA-256 可用于确认下载文件与发布文件一致。macOS 可把包和对应 `.sha256` 下载到同一目录后运行 `shasum -a 256 -c 文件名.sha256`；Windows PowerShell 可用 `(Get-FileHash .\文件名.zip -Algorithm SHA256).Hash` 与表中值比较。校验文件仅引用包文件名，不依赖构建机器路径。Windows 安装包和便携包任选其一；便携包需要完整解压后运行，不能只取出 EXE。

## 功能

### 下载与降噪

- 下载区提供 12 行批量任务，可粘贴视频链接并填写人名、号码/文案、视频名称、正确文案和语言；可以选择是否同步新建剪辑工程。
- 支持全局和逐行设置 DeepFilterNet 降噪强度，**默认值为 0**。未选择降噪时保留原音；处理降噪时只处理音频并复制原视频流。降噪失败会保留可用的视频版本，并可重试。
- 支持引流图片模板、配色和标题行数设置；悬停视频名称可预览标题，手动调整换行和样式后即时查看。
- 自动识别号码的显示会沿用首个手动号码的格式；生成结果只采用本行手动填写的号码，未手动填写时保持无号码。

### 字幕与文字校对

- 听写引擎可选 Deepgram Nova-3（默认）、Gemini、Groq Whisper 或本地 Whisper；可选择识别语言，也可使用自动检测。
- 识别文稿可用于字幕校对和时间线剪辑。Gemini、Vertex 或 Antigravity CLI 可用于文案纠正等 AI 辅助功能；听写引擎和文案校对服务分别设置。
- 可生成中文辅助字幕供编辑校对；手动修改后的中文会保留。辅助字幕只用于编辑查看，不进入视频或 DaVinci 导出。
- 字幕可在时间线上调整样式；支持独立导出字幕文件，以及透明背景字幕视频。

### 时间线与标题卡片

- 多轨时间线支持视频、音频和字幕编辑，可剪切、修剪、调整画面位置和大小，并使用多种分屏及画中画布局。
- 工程可切换 **9:16 竖屏**和 **16:9 横屏**；预览菜单还提供常用分辨率选择。
- 标题卡片栏展示多款讲解标题版式和实际缩略效果。悬停可预览动效，点击后会在播放头新建标题；排版以模板缩略图为参照，预览和导出共用标题布局参数。
- 标题文案会自动换行和缩放。每条标题可单独设置字体、主标题色、装饰线色、底色、底板和全屏状态；也可手动选择文字，为局部字词改色。Jesus、God、Holy Spirit 等默认高亮词会按底板明暗选择对比色。
- 标题配图默认不添加；需要时可手动添加多张图片，放在左侧、右侧、底图或自由拖动到画面中的位置。

### 视频抠图与工程管理

- 抠图区提供独立的视频处理页面，可导入视频、处理背景并继续调整画面。
- 工程首页可按日期和名称管理工程，创建备份并恢复；清理面板可查看缓存、旧发布包和暂存内容后再选择清理。永久删除工程与清理缓存分开操作，删除前会再次确认。

## 安装与运行

### Windows x64

- **安装版：** 下载并解压安装 ZIP，运行“安装剪辑助手.bat”。
- **便携版：** 完整解压 ZIP，运行“启动剪辑助手.bat”；保留整个解压目录，不要只复制 EXE。
- Windows EXE 当前未进行代码签名。

### macOS Apple Silicon

下载 DMG 或 ZIP，将“剪辑助手.app”移入“应用程序”。当前包为 ad-hoc 签名、未经过 Apple 公证；首次打开时 macOS 可能提示确认。Apple Silicon CI 构建已通过，但 WKWebView、Keychain、拖放、完整导出和权限提示尚未在实体 Mac 上逐项人工验收。

## 用户数据与凭证

- Windows 工程、设置、编辑器数据和日志默认位于 `%USERPROFILE%\Documents\ChatGPT\剪辑助手\用户数据`。
- macOS 用户数据默认位于 `~/Library/Application Support/剪辑助手/用户数据`。
- 软件会按当前 Windows 用户或 macOS 账户自动确定用户数据目录，不依赖开发者电脑上的固定绝对路径。剪辑工程引用的原始视频/音频仍可能位于你选择的素材目录；把工程迁移到另一台电脑后，请在工程中重新定位缺失素材。
- Windows 上保存的 API 凭证使用 DPAPI，绑定当前 Windows 用户；macOS 使用 Apple Keychain。普通应用设置保存在用户数据目录中。环境变量提供的密钥仍由系统环境管理。
- Antigravity CLI 的登录状态由该外部工具管理；剪辑助手保存工具位置并调用它。
- 下载和导出文件写入软件中选定的位置。迁移到另一台 Windows 电脑或另一个用户时，DPAPI 凭证通常需要重新配置。

## 从源码构建

### Windows

在 Windows x64 上运行 `build.ps1`。构建需要 Python 3.14.10 或更新版本；脚本优先使用 `%LOCALAPPDATA%\ClipAssistant\toolchains\python31410\python.exe`，没有该工具链时使用 `py -3.14`。构建脚本会获取并校验 FFmpeg/FFprobe 9.0.2，生成的程序位于 `release\剪辑助手`。

### macOS

macOS 构建要求 Apple Silicon 和 Python 3.14.10。可在 macOS 上运行 `scripts/build_macos.sh`；仓库中的 GitHub Actions 工作流也会分别构建 Windows x64 和 macOS Apple Silicon 包。

本版本由仓库内 [Windows 构建工作流](https://github.com/zy2589/Jianjizhushou/actions/workflows/build-windows.yml)和 [macOS 构建工作流](https://github.com/zy2589/Jianjizhushou/actions/workflows/build-macos.yml)生成。每次构建和产物状态见本版本说明中的 Actions 运行链接。源码差异未在开发者本机重新打包。

## 安全与使用范围

[本版文字审核报告](docs/security/reports/security-audit-20261211-082936.md)记录了当前源码、依赖、WebView 与本地服务、文件和归档路径、子进程、凭据、构建工作流及两平台发布工件的审核范围、发现和限制；它不是第三方安全认证。

本软件和仓库仅供作者本人及朋友个人使用；未经作者许可，不得转售、公开传播或用于商业用途。第三方依赖、模型和素材遵循各自许可证。

## 仓库内容

- `core/`：应用、下载器、剪辑编辑器及媒体处理源码。
- `assets/`、`resources/`：程序界面、媒体运行资源、模型和素材。
- `scripts/`、`macos/`：Windows/macOS 打包与平台组件。
- `tests/`：自动化回归和安全测试。
- `docs/`：版本说明、审核报告和使用资料。
- `build.ps1`：Windows 本地构建入口。
