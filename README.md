# 剪辑助手

Windows x64 与 macOS Apple Silicon 桌面剪辑助手，用于视频下载与降噪、字幕听写和校对、多轨时间线剪辑、讲解标题卡片及视频抠图。

**当前版本：** [v20261208-103250（2026-12-08）](https://github.com/zy2589/-/releases/tag/v20261208-103250) · [下载 Windows/macOS 版本](https://github.com/zy2589/-/releases/tag/v20261208-103250) · [文字版安全审核报告](docs/security/reports/security-audit-20261208-111200.md) · [版本说明](docs/releases/剪辑助手-20261208-103250-版本说明.md)

本版源码快照为 [v20261208-103250 tag](https://github.com/zy2589/-/tree/v20261208-103250)。Windows/macOS Apple Silicon 自动构建均通过；首次使用和平台限制见下文。

## 下载

| 平台 | 下载包 | SHA-256 | 校验文件 |
|---|---|---|---|
| Windows x64 安装包 | [ZIP](https://github.com/zy2589/-/releases/download/v20261208-103250/ClipAssistant-installer-20261208-103250.zip) | `5EEB1F2EC4E1FC4AD1BCAD4BFEE8D7B0718B6EC7C489D45DEAD28FCB6B7D2710` | [`.sha256`](https://github.com/zy2589/-/releases/download/v20261208-103250/ClipAssistant-installer-20261208-103250.zip.sha256) |
| Windows x64 便携包 | [ZIP](https://github.com/zy2589/-/releases/download/v20261208-103250/ClipAssistant-portable-20261208-103250.zip) | `3BC23135C9F9D1117173B63BD306CB18BD9B645056C9FBF33C6386A9A76C8C8F` | [`.sha256`](https://github.com/zy2589/-/releases/download/v20261208-103250/ClipAssistant-portable-20261208-103250.zip.sha256) |
| macOS Apple Silicon | [DMG](https://github.com/zy2589/-/releases/download/v20261208-103250/ClipAssistant-macos-20261208-103250.dmg) | `D44392B629D3AF614C4232AD3361F6EF4529235DF793DEDA23E074EE32F7AC60` | [`.sha256`](https://github.com/zy2589/-/releases/download/v20261208-103250/ClipAssistant-macos-20261208-103250.dmg.sha256) |
| macOS Apple Silicon | [ZIP](https://github.com/zy2589/-/releases/download/v20261208-103250/ClipAssistant-macos-20261208-103250.zip) | `FAD1004307B42DB231E6DD130590DA8FA0DF94B8DE8E7F680EAAD9E26A813615` | [`.sha256`](https://github.com/zy2589/-/releases/download/v20261208-103250/ClipAssistant-macos-20261208-103250.zip.sha256) |

SHA-256 可用于确认下载文件与发布文件一致。Windows 安装包和便携包任选其一；便携包需要完整解压后运行，不能只取出 EXE。

## 功能

### 下载与降噪

- 下载区提供 12 行批量任务，可粘贴视频链接并填写人名、号码/文案、视频名称、正确文案和语言；可以选择是否同步新建剪辑工程。
- 支持全局和逐行设置 DeepFilterNet 降噪强度，**默认值为 0**。未选择降噪时保留原音；处理降噪时只处理音频并复制原视频流。降噪失败会保留可用的视频版本，并可重试。
- 支持引流图片模板、配色和标题行数设置；悬停视频名称可预览标题，手动调整换行和样式后即时查看。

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
- Windows 上保存的 API 凭证使用 DPAPI，绑定当前 Windows 用户；macOS 使用 Apple Keychain。普通应用设置保存在用户数据目录中。环境变量提供的密钥仍由系统环境管理。
- Antigravity CLI 的登录状态由该外部工具管理；剪辑助手保存工具位置并调用它。
- 下载和导出文件写入软件中选定的位置。迁移到另一台 Windows 电脑或另一个用户时，DPAPI 凭证通常需要重新配置。

## 从源码构建

### Windows

在 Windows x64 上运行 `build.ps1`。构建需要 Python 3.14.10 或更新版本；脚本优先使用 `%LOCALAPPDATA%\ClipAssistant\toolchains\python31410\python.exe`，没有该工具链时使用 `py -3.14`。构建脚本会获取并校验 FFmpeg/FFprobe 9.0.2，生成的程序位于 `release\剪辑助手`。

### macOS

macOS 构建要求 Apple Silicon 和 Python 3.14.10。可在 macOS 上运行 `scripts/build_macos.sh`；仓库中的 GitHub Actions 工作流也会分别构建 Windows x64 和 macOS Apple Silicon 包。

最近一次构建验证：本地 Windows 门禁通过，包括媒体预检、4 项 Python 回归、8 项 Node 安全测试、UI 资源生成、PyInstaller 构建和 `pip check`；[Windows CI](https://github.com/zy2589/-/actions/runs/47924408387) 与 [macOS CI](https://github.com/zy2589/-/actions/runs/47924407979) 均成功。

## 安全与使用范围

[本版文字审核报告](docs/security/reports/security-audit-20261208-111200.md)记录了源码、依赖、WebView 与本地服务、文件和归档路径、子进程、凭据、构建工作流及两平台发布工件的审核范围、发现和限制。SEC-08 标题颜色滤镜图问题已修复。报告同时说明了未完成的在线全量依赖扫描、实体 Mac 验收、Windows 代码签名和 macOS 公证；它不是第三方安全认证。

本软件和仓库仅供作者本人及朋友个人使用；未经作者许可，不得转售、公开传播或用于商业用途。第三方依赖、模型和素材遵循各自许可证。

## 仓库内容

- `core/`：应用、下载器、剪辑编辑器及媒体处理源码。
- `assets/`、`resources/`：程序界面、媒体运行资源、模型和素材。
- `scripts/`、`macos/`：Windows/macOS 打包与平台组件。
- `tests/`：自动化回归和安全测试。
- `docs/`：版本说明、审核报告和使用资料。
- `build.ps1`：Windows 本地构建入口。
