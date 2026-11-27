# 仓库历史与独立演进说明

> **重要声明**：Webot 已正式脱离原 `deepseek-harness`（`dsh`）独立演进。**后续不再合并上游分支、不再跟踪上游提交**，仓库内的 `webot/packages/`、`webot/apps/`、`webot/scratch-webot/`、`native/` 与根目录配置均为 Webot 自有源码，可直接重构演进。

## 历史起点记录（归档）

Webot 最初基于以下历史快照分叉并将内部包作用域统一迁移为 `@webot/*`：

- 历史起点 Tag / Commit：`dsh-v0.2.3-alpha.2`（`fb0a5e9cd28fc25fa45020ed692623c1bb589a0c`）
- 包命名迁移：CLI / 包 / 环境变量 / 状态目录从 `dsh` 改为 `webot`（`~/.webot`），与原 `dsh` 环境完全隔离。

## Webot 核心自有能力与工程结构

在原快照基础上，Webot 确立并持续演进了以下通用桌面应用控制能力：

1. **项目即目标应用模型**：
   - [webot/packages/workspace/workspace](webot/packages/workspace/workspace/src/types.ts)：扩展 `WorkspaceRecord` 支持可选 `targetApp` 绑定字段。
   - [webot/packages/api/workspace-controller](webot/packages/api/workspace-controller/src/index.ts)：新增 macOS 运行及已安装应用枚举（`listAvailableApps`）与受管应用项目目录创建（`createForApp`，写入 `.webot/app.json` 与 `AGENTS.md`）。
   - [webot/packages/client/ui-workspace](webot/packages/client/ui-workspace/src/client/AppPickerModal.tsx)：新建「选择要控制的应用」选择器 UI、应用图标展示与本地文件夹回退。
2. **通用控制运行时与安全护栏**：
   - [webot/scratch-webot/src/plugin.ts](webot/scratch-webot/src/plugin.ts)：`webot-app-control` 插件按会话绑定 `targetApp` 系统提示词与 `tools.guard`（`WEBOT_PROJECT_APP_MISMATCH`），并提供 `webot_confirm_action`、`webot_ocr_file`、`webot_permissions`、`webot_status`。
   - [webot/scratch-webot/src/tasks.ts](webot/scratch-webot/src/tasks.ts)：按项目 `.webot/tasks.json` 持久化自然语言自动化任务。
   - [webot/scratch-webot/cua.patch.yml](webot/scratch-webot/cua.patch.yml)：开启 `agentPreset: ptc` 以支持编程式 `cua_run_code` 控制。
3. **macOS 原生辅助与独立交付**：
   - [native/ocr/](native/ocr/main.swift)：Apple Vision OCR CLI，不依赖外网模型即可提取截图坐标与文本。
   - [.github/workflows/build-desktop.yml](.github/workflows/build-desktop.yml) 与 `webot/apps/desktop/scripts/`：macOS arm64 Electron 打包、无自动更新服务器的独立 DMG/ZIP 交付方案。

## 工具链与离线构建提示

| 依赖 / 工具 | 当前版本 / 来源 | 注意事项 |
|---|---|---|
| Node.js | `24.22.3`（`/opt/homebrew/opt/node@24`） | 低于 Node 24 的环境运行单测或打包脚本可能出现兼容性问题 |
| pnpm | `11.28.5` | 执行构建与门禁脚本时需 `cd webot` |
| `xlsx` 依赖 | `0.20.3`（`https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz`） | 内置在 `webot/pnpm-lock.yaml` 中，离线重装需确保能访问该地址或缓存复用 `node_modules` |
| Dev Helper 签名 | 本地 `Apple Development` 证书 | 重编 `helper/Webot Computer Use Dev.app` 时须保持同一证书身份签名，否则需在系统设置重新勾选 TCC 权限 |
