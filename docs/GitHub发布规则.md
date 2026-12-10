# GitHub 发布规则

- 仓库保持公开，不调整可见性。
- 只有用户明确说“上传”后，才创建或上传新的 GitHub Release/版本标签；构建、安装或修复本身不触发上传。
- 每次发布使用本地日期和时间命名，按用户既定要求同时准备独立可用的安装包与便携压缩包；压缩包及校验文件作为 Release 附件。
- 每个 Release 的版本说明都附安全审核报告。报告按项目实际风险填写，缺少证据的项目标为未验证/不适用，不编造检查结果。
- 安全审核报告整体放在 GitHub Markdown `<details>` 折叠区中，摘要写“安全审核报告（点击展开）”；需要表格表达的检查项用表格呈现。不包含数字签名状态。
- 发布说明模板见 `GitHub发布说明模板.md`。本地完成构建、复检和报告后，等待用户明确授权上传。

## 当前版本基线

- 2026-11-19 已发布 `v20261119-190141`，并清除其他 GitHub Releases 和远端版本标签；公开仓库、`master` 分支及 Git 提交历史保留。本地版本标签也已清理，仅保留 `v20261119-190141`。打包源码基线为 `a48b97faeaf46d8cd263fdde40e2be7e60244b3c`，Release 标签包含首页和版本说明提交 `26e75bd`；版本说明见 `docs/releases/剪辑助手-20261119-190141-版本说明.md`。
- 后续版本以发布时的 `master` 提交为代码基线，重新构建安装包和便携包，并使用新的本地日期时间命名；上传前仍需用户明确授权。
- 2026-11-25 本次版本为 `v20261125-205621`，代码基线 `ec526ec8d9aeff3b2e1a1496ed74a3d901f34d97`，来自分支 `codex/update-current-version-20261125`。本次按用户要求从新分支准备发布；`master` 仍停在 `cef4a243e5a5db2aff6e0da455a5bc6403e0b2e7`。版本说明和安全审核报告分别见 `docs/releases/剪辑助手-20261125-205621-版本说明.md` 与 `docs/security/剪辑助手安全审核报告-20261125-205621.md`。
- 2026-11-29 已发布 `v20261129-094106`，源码构建基线为 `d771b8346724beede78fbb3ec302eb169b18d2ff`，来自分支 `codex/update-current-version-20261129`；Release 标签包含 README、安全审核报告和版本说明提交 `9b2614d9f16130f960ef72eeb2d7b0841fcbd26c`。附件包括 Windows x64 安装包/便携包和 macOS Apple Silicon ZIP/DMG，每个包均附 SHA-256。版本说明和安全审核报告分别见 `docs/releases/剪辑助手-20261129-094106-版本说明.md` 与 `docs/security/reports/security-audit-20261129.md`。
- 2026-12-11 已发布 `v20261211-001606`（标题：`剪辑助手 v20261211-001606`），源码构建基线为 `8027876b420a0ef2f9fd1d64b2102d8fb05980cc`，来自分支 `codex/update-current-version-20261210`；Release 标签指向包含 README、版本说明和安全审核报告的提交 `19934c1d8f600d1a7efe9ae760696c4752c97872`。Windows x64 与 macOS Apple Silicon 均由仓库 GitHub Actions 成功构建，运行分别为 `48533874536`、`48533961620`。Release 附有 Windows 安装包/便携包、macOS ZIP/DMG 及各自 SHA-256 文件。版本说明和安全审核报告分别见 `docs/releases/剪辑助手-20261211-001606-版本说明.md` 与 `docs/security/reports/security-audit-20261211-001606.md`。
- 2026-12-11 已发布 `v20261211-080344`（标题：`剪辑助手 v20261211-080344`），源码构建基线为 `07814688ae6ef1d4a59f8a4851e1ea2617d7e5a2`，来自分支 `codex/update-current-version-20261210`；Windows x64 与 macOS Apple Silicon 均由仓库 GitHub Actions 成功构建，运行分别为 `48623695290`、`48623703286`。本版自动识别号码会沿用首个手动号码的分组格式。Release 附有 Windows 安装包/便携包、macOS ZIP/DMG 及各自 SHA-256 文件。版本说明和安全审核报告分别见 `docs/releases/剪辑助手-20261211-080344-版本说明.md` 与 `docs/security/reports/security-audit-20261211-080344.md`。
