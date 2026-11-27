# AGENTS.md

本文件面向在 `/Users/lscho/www/webot` 仓库中工作的 AI Coding Agent，提供仓库演进约束、运行安全边界与按任务路由的**文档索引**。修改内层 `webot/packages/`、`webot/apps/` 或 `webot/docs/` 时，必须同时遵守内层 [webot/AGENTS.md](webot/AGENTS.md)。

## 核心约定

1. **独立仓库演进（已脱离上游）**：Webot 已完全脱离原 `deepseek-harness` 上游独立演进，后续不会再与上游合并或 cherry-pick。可根据需求直接在 [webot/packages/](webot/packages/)、[webot/apps/](webot/apps/)、[webot/scratch-webot/](webot/scratch-webot/)、[native/](native/) 与根目录文档中实现并修改功能。
2. **分层职责清晰**：通用底层架构、Workspace 控制器、前端组件、CUA 与桌面端宿主修改落在对应的 `webot/packages/` / `webot/apps/`；部署装配补丁、项目级提示词护栏与本地 OCR/任务桥接插件保留在 [webot/scratch-webot/](webot/scratch-webot/)。
3. **运行状态隔离**：任何本地运行、脚本或测试均须保持状态位于 `~/.webot`（`WEBOT_HOME` / `WEBOT_AGENTS_HOME` / `WEBOT_TASKS`，应用控制项目目录默认位于 `~/.webot/projects/`），不得写入或污染 `~/.dsh` 或 `~/.agents`。
4. **桌面控制安全护栏**：
   - 不得绕过项目级 `targetApp` 隔离守卫（`WEBOT_PROJECT_APP_MISMATCH`）或 CUA 应用级授权控制（`cuaAccess` / `ApplicationAccess`）；
   - 发送消息、发送邮件、提交表单、支付、删除等不可逆或高风险外部动作前，须经由 `webot_confirm_action` 触发人工确认卡片；
   - 不得直接读取或解密第三方桌面应用的私密本地数据库，统一通过 AX Tree、CUA 输入事件及屏幕截图 + `webot_ocr_file` 交互。
5. **macOS 签名与凭据安全**：绝不提交 `.env.macos`、`*.p12`、`*.p8` 或真实 Token；重新编译 `helper/Webot Computer Use Dev.app` 时须保持同一证书身份签名，以免失效已授予的 TCC 权限。

## 文档索引

### 1. Webot 项目与定制层（根目录）

| 主题 | 文档 | 说明 |
|---|---|---|
| 项目总览 | [README.md](README.md) | 通用桌面应用控制定位、目录结构、启动方式与工具能力 |
| 文档导航 | [docs/README.md](docs/README.md) | 根目录 `docs/` 与内层 `webot/docs/` 的分工索引 |
| 架构与护栏 | [docs/architecture.md](docs/architecture.md) | 应用绑定项目模型、Cordis patch 叠加、`WEBOT_PROJECT_APP_MISMATCH` 守卫、`webot_confirm_action` 与 `.webot/tasks.json` |
| 本地开发与权限 | [docs/macos-setup-and-permissions.md](docs/macos-setup-and-permissions.md) | Node/pnpm/Swift 工具链、`webot-ocr` 编译、Dev Helper 签名与 macOS TCC 授权 |
| macOS 打包与 CI | [docs/macos-packaging.md](docs/macos-packaging.md) | GitHub Actions 流水线、Apple 凭据映射、独立打包模式与版本规则 |
| 历史起点说明 | [UPSTREAM.md](UPSTREAM.md) | 历史分叉起点、`dsh` -> `webot` 独立声明、`xlsx@0.20.3` 离线构建注意事项 |

### 2. 应用控制插件、原生组件与打包脚本入口

| 关注点 | 关键文件 |
|---|---|
| 启动入口 | [run.sh](run.sh) |
| 运行时应用控制插件 | [webot/scratch-webot/src/plugin.ts](webot/scratch-webot/src/plugin.ts) |
| 项目级任务存储工具 | [webot/scratch-webot/src/tasks.ts](webot/scratch-webot/src/tasks.ts) |
| Cordis 裁剪与注入补丁 | [webot/scratch-webot/cordis.patch.yml](webot/scratch-webot/cordis.patch.yml) |
| macOS CUA Helper 挂载配置 | [webot/scratch-webot/cua.patch.yml](webot/scratch-webot/cua.patch.yml) |
| Workspace Schema 与应用绑定 | [webot/packages/workspace/workspace/src/types.ts](webot/packages/workspace/workspace/src/types.ts) |
| 应用发现与项目初始化控制器 | [webot/packages/api/workspace-controller/src/app-discovery.ts](webot/packages/api/workspace-controller/src/app-discovery.ts)、[webot/packages/api/workspace-controller/src/app-project.ts](webot/packages/api/workspace-controller/src/app-project.ts) |
| 前端应用选择器 UI | [webot/packages/client/ui-workspace/src/client/AppPickerModal.tsx](webot/packages/client/ui-workspace/src/client/AppPickerModal.tsx) |
| Vision OCR CLI | [native/ocr/main.swift](native/ocr/main.swift)、[native/ocr/build.sh](native/ocr/build.sh) |
| GitHub Actions macOS 工作流 | [.github/workflows/build-desktop.yml](.github/workflows/build-desktop.yml) |
| 桌面端打包模板与脚本 | [webot/apps/desktop/.env.macos.example](webot/apps/desktop/.env.macos.example)、[webot/apps/desktop/scripts/desktop-package-environment.mjs](webot/apps/desktop/scripts/desktop-package-environment.mjs)、[webot/apps/desktop/scripts/electron-builder-config.mjs](webot/apps/desktop/scripts/electron-builder-config.mjs)、[webot/apps/desktop/scripts/package-macos.ts](webot/apps/desktop/scripts/package-macos.ts)、[webot/apps/desktop/scripts/package-target.ts](webot/apps/desktop/scripts/package-target.ts) |

### 3. 底层 `@webot/*` Harness 文档索引（`webot/`）

在改动 `webot/` 下的核心框架、工具、持久化、桌面宿主或测试时，按需阅读以下中文权威文档（完整清单见 [webot/AGENTS.md](webot/AGENTS.md)）：

| 任务场景 | 必读文档 |
|---|---|
| 内层总规范与门禁命令 | [webot/AGENTS.md](webot/AGENTS.md)、[webot/docs/AGENTS.md](webot/docs/AGENTS.md) |
| Harness 架构、Profile 与扩展点 | [webot/docs/architecture.zh.md](webot/docs/architecture.zh.md) |
| Cordis 基础与瀑布流/副作用模型 | [webot/docs/cordis-primer.zh.md](webot/docs/cordis-primer.zh.md)、[webot/docs/cordis-tutorial/index.zh.md](webot/docs/cordis-tutorial/index.zh.md) |
| 搭建流程、TS Project Layout 与构建图 | [webot/docs/development.zh.md](webot/docs/development.zh.md) |
| 分层测试策略、覆盖率与快照约定 | [webot/docs/testing.zh.md](webot/docs/testing.zh.md) |
| 编码规范与防御性审查规则 | [webot/docs/core-guidelines/README.md](webot/docs/core-guidelines/README.md)、[webot/docs/defensive-patterns/README.md](webot/docs/defensive-patterns/README.md) |
| 包分组职责总览 | [webot/packages/README.zh.md](webot/packages/README.zh.md) |
| 能力接缝、术语、工具与配置目录 | [webot/docs/capability-seams.zh.md](webot/docs/capability-seams.zh.md)、[webot/docs/glossary.zh.md](webot/docs/glossary.zh.md)、[webot/docs/tool-catalog.zh.md](webot/docs/tool-catalog.zh.md)、[webot/docs/config-catalog.zh.md](webot/docs/config-catalog.zh.md) |
| 子系统参考与 macOS CUA Helper | [webot/docs/subsystems/README.zh.md](webot/docs/subsystems/README.zh.md)、[webot/packages/experimental/cua-macos/README.md](webot/packages/experimental/cua-macos/README.md)、[webot/packages/experimental/cua-macos/native/README.zh.md](webot/packages/experimental/cua-macos/native/README.zh.md) |
| Electron 桌面应用与打包细节 | [webot/apps/desktop/README.zh.md](webot/apps/desktop/README.zh.md)、[webot/apps/desktop/packaging/README.zh.md](webot/apps/desktop/packaging/README.zh.md) |
| 通用用户指南索引 | [webot/docs/user/index.zh.md](webot/docs/user/index.zh.md) |

## 常用验证命令

```sh
# 1. 编译本地 Vision OCR
cd /Users/lscho/www/webot/native/ocr && ./build.sh

# 2. 启动本地 Webot Web 控制台
cd /Users/lscho/www/webot && ./run.sh --no-open

# 3. 内层全量构建（Typert 声明 + Host/Client 编译 + Web 构建检查）
cd /Users/lscho/www/webot/webot && pnpm run build

# 4. 静态质量门禁（国际化完整性、禁止 as unknown、Lint）
cd /Users/lscho/www/webot/webot
pnpm run verify-client-ui-i18n
pnpm run verify-no-unknown-casts
pnpm run lint

# 5. 桌面打包预检（无签名）与核心单测
cd /Users/lscho/www/webot/webot
./node_modules/.bin/tsx apps/desktop/scripts/package-target.ts mac-arm64 --check --unsigned
./node_modules/.bin/vitest run apps/desktop/tests/desktop-package-environment.spec.ts apps/desktop/tests/macos-signature.spec.ts apps/desktop/tests/package-macos.spec.ts
```
