# 剪辑助手

Windows x64 与 macOS Apple Silicon 桌面剪辑助手，提供**视频下载与降噪、时间线剪辑、讲解标题卡片、CC 语音识别和视频抠图**。标题卡片有多种讲解版式，以模板缩略图为排版参照；长文案会自动换行和缩放，预览与导出沿用同一套布局。可逐条调整标题字体、颜色和位置，并使用 9:16 或 16:9 全屏版式。下载降噪强度默认是 0，可按任务手动调整。

macOS 版由 GitHub Actions 在 Apple Silicon runner 构建，并通过自动化测试和打包检查；WKWebView、Keychain、拖放与导出流程尚未在真实 Mac 上逐项人工验收，详见本次安全审核报告。

当前发布版本：[v20261208-103250（2026-12-08）](https://github.com/zy2589/-/releases/tag/v20261208-103250)，提供 Windows x64 安装包/便携包与 macOS Apple Silicon ZIP/DMG；发布页列有 SHA-256 校验文件及完整文字版安全审核报告。标题卡片、降噪默认值、构建验证和平台限制见[本版说明](docs/releases/剪辑助手-20261208-103250-版本说明.md)与[安全审核报告](docs/security/reports/security-audit-20261208-111200.md)。

## 版权与使用范围

本软件及本仓库内容仅供作者本人和朋友个人使用。仓库公开仅用于版本备份和恢复，不代表授权其他人使用或再分发。未经作者许可，不得转售、公开传播或用于商业用途。第三方依赖、模型及素材遵循其各自的许可证。

## 功能

- **下载区域**：固定显示 12 行任务，支持按人名、号码、视频名称和可选链接分别创建任务。降噪强度初始为 0，可手动调整；启用降噪时只处理音频并复制原视频流，不做视频压缩转码。悬停视频名称可预览标题，并在预览框中手动换行、即时查看导出效果。
- **剪辑区域**：内置 MLT 7.42 多轨时间线核心，管理叠放的视频和音频轨道，可逐帧剪切、精细修剪、调色、调整画面位置与大小，并提供上下分区、多分区、斜切和多个画中画等布局。标题卡片提供多款讲解样式，以模板缩略图为排版基准，预览和导出使用统一的换行、字号与装饰参数；长文案会自动换行和缩放。每条标题可单独调整字体、颜色和位置，也可选择 9:16 或 16:9 全屏版式。
- **CC 语音识别**：Deepgram Nova-3 为默认引擎，也可手动选择 Gemini、Groq Whisper 或本地 Whisper。Gemini 服务繁忙时会自动重试并切换备用模型；识别结果可与文稿匹配，常见专有名词按正确大小写显示。
- **抠图区域**：提供两个独立页面，可分别导入和处理视频。
- **工程首页与数据维护**：按日期和名称管理剪辑工程。清理面板可统计并清除过期预览、转写、临时、WebView 和 Python 字节码缓存，也可删除旧发布包及打包暂存；工程永久删除为单独的可选项，并在执行前再次确认。当前安装版、当前发布目录、登录资料、设置、凭据和 Downloads 中的源视频不会被清理。

## 账号和 API 凭证

从软件设置中保存的 Gemini、Vertex、Groq、Deepgram API 密钥，以及 Vertex 服务账号 JSON，在 Windows 上使用 DPAPI 按**当前 Windows 用户**加密保存，在 macOS 上使用 Apple Keychain 保存。应用设置中的模型、服务商、项目编号等普通配置保存在 JSON 文件中，不属于凭证加密范围。通过系统环境变量提供的 API 密钥由系统环境配置管理，软件不会再次加密。

DPAPI 凭证与当前 Windows 用户配置关联。迁移到其他 Windows 用户或电脑时，原凭证通常无法直接解密，需要在新环境重新配置。Antigravity 登录由外部 `agy` 工具管理；本应用保存工具路径，登录凭证由该工具处理。

## 数据位置

- Windows 安装目录：`%LOCALAPPDATA%\Programs\剪辑助手`
- Windows 工程、应用设置、运行配置和凭证：`文档\ChatGPT\剪辑助手\用户数据`
- macOS 工程、应用设置和运行配置：`~/Library/Application Support/剪辑助手/用户数据`；API 凭证保存在 Apple Keychain。
- 工程首页可选择永久删除全部工程；缓存和旧包清理不会删除设置、凭据或原始下载视频。
- 下载和导出文件：保存在软件中选择的目标目录

安装、运行和构建使用本项目自带的应用组件与用户选择的媒体文件，不读取、复制或迁移其他剪辑软件的工程或程序数据。请保留本软件自己的“用户数据”目录；只在确认不再需要工程时，才在清理面板中勾选永久删除工程。

## 安装、运行与构建

- Windows 安装：运行 `安装剪辑助手.bat`；也可解压便携包并运行 `启动剪辑助手.bat`。
- macOS 安装：下载 Apple Silicon 的 DMG 或 ZIP，将“剪辑助手.app”拖入“应用程序”。本次 macOS 包未完成 Apple 公证，Gatekeeper 可能限制启动；若系统阻止，请先查看安全审核报告并确认是否继续使用。
- 在本项目工作区直接运行：先运行 `build.ps1`，再运行 `运行剪辑助手.bat`。源码模式会使用构建脚本生成并校验过的 `.build\package-resources`；如果还没有构建资源，则回退到 `resources` 中的开发资源。
- Windows 构建：运行 `build.ps1`，输出到 `release\剪辑助手`。构建环境需使用 Python 3.14.10 或更新版本；首次创建 `.venv` 时优先使用 `%LOCALAPPDATA%\ClipAssistant\toolchains\python31410\python.exe`，该工具链不存在时检查系统 `py -3.14`。首次构建会从 Gyan 下载 FFmpeg 9.0.2 并按固定 SHA-256 校验，缓存到项目 `.build`。
- macOS Apple Silicon 构建由 `.github/workflows/build-macos.yml` 在 GitHub Actions runner 上执行；Windows 构建由 `.github/workflows/build-windows.yml` 执行。

## 最新版本

当前发布版本：[`v20261130-181511`](https://github.com/zy2589/-/releases/tag/v20261130-181511)。

- Windows 安装包：[ClipAssistant-installer-20261130-181511.zip](https://github.com/zy2589/-/releases/download/v20261130-181511/ClipAssistant-installer-20261130-181511.zip)
- Windows 安装包校验：[ClipAssistant-installer-20261130-181511.zip.sha256](https://github.com/zy2589/-/releases/download/v20261130-181511/ClipAssistant-installer-20261130-181511.zip.sha256)
- Windows 便携包：[ClipAssistant-portable-20261130-181511.zip](https://github.com/zy2589/-/releases/download/v20261130-181511/ClipAssistant-portable-20261130-181511.zip)
- Windows 便携包校验：[ClipAssistant-portable-20261130-181511.zip.sha256](https://github.com/zy2589/-/releases/download/v20261130-181511/ClipAssistant-portable-20261130-181511.zip.sha256)
- macOS Apple Silicon DMG：[ClipAssistant-macos-20261130-181511.dmg](https://github.com/zy2589/-/releases/download/v20261130-181511/ClipAssistant-macos-20261130-181511.dmg)
- macOS Apple Silicon DMG 校验：[ClipAssistant-macos-20261130-181511.dmg.sha256](https://github.com/zy2589/-/releases/download/v20261130-181511/ClipAssistant-macos-20261130-181511.dmg.sha256)
- macOS Apple Silicon ZIP：[ClipAssistant-macos-20261130-181511.zip](https://github.com/zy2589/-/releases/download/v20261130-181511/ClipAssistant-macos-20261130-181511.zip)
- macOS Apple Silicon ZIP 校验：[ClipAssistant-macos-20261130-181511.zip.sha256](https://github.com/zy2589/-/releases/download/v20261130-181511/ClipAssistant-macos-20261130-181511.zip.sha256)
- 本版本的变更和安全审核报告见 [Release 页面](https://github.com/zy2589/-/releases/tag/v20261130-181511) 与 [本地报告](docs/security/reports/security-audit-20261130-181511.md)。

## 本地构建记录

- 本地构建记录和历史发布说明保存在 `docs/releases/`；本机打包本身不会创建 GitHub Release。

## GitHub 发布

发布节奏、授权规则和折叠式安全审核报告格式见 [`docs/GitHub发布规则.md`](docs/GitHub发布规则.md) 与 [`docs/GitHub发布说明模板.md`](docs/GitHub发布说明模板.md)。仓库首页的 Release 区只保留最新版本；源码提交历史继续保留。

## 项目目录与文件归档

- `core/`：应用、下载器和编辑器源码。
- `assets/`、`resources/`：界面资源、媒体引擎、模型和运行时资源。
- `用户数据/`：本机工程、运行配置、日志和下载设置；需要保留，不用于放源码或发布包。
- `.venv/`：开发与构建使用的 Python 环境。
- `%LOCALAPPDATA%\ClipAssistant\toolchains\python31410/`：剪辑助手构建使用的用户级 Python 工具链；与项目 `.venv/` 和 `.build/` 分开。
- `.build/`：项目专属、可重新生成的构建中间件与缓存，由构建脚本管理；不作为其他程序的共享工具链目录。
- `scripts/`：安装包和便携包生成脚本；脚本的临时暂存仍写入项目 `.build/`。
- `release/`：构建生成的程序包，供本机安装或发布使用；不提交到源码版本。
- `docs/`：操作说明、修改记录和参考图片。

根目录只保留项目总览、依赖清单、程序入口和安装/运行/构建脚本。新生成的中间文件放入 `.build/`，发布包放入 `release/`，工程数据放入 `用户数据/`。下载与导出文件仍保存到软件中选择的位置。
