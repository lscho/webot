# AGENTS.md

本文件面向在 `/Users/lscho/www/webot` 仓库中工作的 AI Coding Agent，提供仓库边界约束与按任务路由的**文档索引**。修改内层 `webot/packages/`、`webot/apps/` 或 `webot/docs/` 时，必须同时遵守内层 [webot/AGENTS.md](webot/AGENTS.md)。

## 核心约定

1. **双层结构边界**：优先在 [webot/scratch-webot/](webot/scratch-webot/)、根目录脚本与 [native/](native/) 中实现 Webot 定制能力；除非插件扩展点无法表达，否则不要修改上游核心源码（所有基线偏离须记录在 [UPSTREAM.md](UPSTREAM.md)）。
2. **禁止合并上游分支**：`webot/` 是锁定的 `deepseek-harness` 改名基线，仅按季度安全策略做记录在案的 cherry-pick，不得擅自与上游历史合并。
3. **运行状态隔离**：任何本地运行、脚本或测试均须保持状态位于 `~/.webot`（`WEBOT_HOME` / `WEBOT_AGENTS_HOME` / `WEBOT_TASKS`），不得写入或污染 `~/.dsh` 或 `~/.agents`。
4. **微信安全护栏**：不得绕过 `wechat_send` 的人工确认弹窗（`askSendApproval`）或 `internalCua` 隔离守卫，不得通过 `wechat_click_text` 触发发送，也不得读取/解密微信数据库。
5. **macOS 签名与凭据安全**：绝不提交 `.env.macos`、`*.p12`、`*.p8` 或真实 Token；重新编译 `helper/Webot Computer Use Dev.app` 时须保持同一证书身份签名。

## 文档索引

### 1. Webot 项目与定制层（根目录）

| 主题 | 文档 | 说明 |
|---|---|---|
| 项目总览 | [README.md](README.md) | 项目定位、目录结构、启动方式、工具列表与已知限制 |
| 文档导航 | [docs/README.md](docs/README.md) | 根目录 `docs/` 与内层 `webot/docs/` 的分工索引 |
| 架构与护栏 | [docs/architecture.md](docs/architecture.md) | 双层目录结构、Cordis patch 叠加、`internalCua` 拦截、`wechat_send` 审批与 `tasks.json` |
| 本地开发与权限 | [docs/macos-setup-and-permissions.md](docs/macos-setup-and-permissions.md) | Node/pnpm/Swift 工具链、`webot-ocr` 编译、Dev Helper 重签与 macOS TCC 授权 |
| macOS 打包与 CI | [docs/macos-packaging.md](docs/macos-packaging.md) | GitHub Actions 流水线、Apple 凭据映射、无更新服务器独立打包模式与版本规则 |
| 上游基线记录 | [UPSTREAM.md](UPSTREAM.md) | 上游基线 Tag/Commit、本地非插件修改清单、`xlsx@0.20.3` 依赖说明 |

### 2. 微信插件、原生组件与打包脚本源码入口

| 关注点 | 关键文件 |
|---|---|
| 启动入口 | [run.sh](run.sh) |
| 微信核心插件 | [webot/scratch-webot/src/plugin.ts](webot/scratch-webot/src/plugin.ts) |
| 自然语言任务存储 | [webot/scratch-webot/src/tasks.ts](webot/scratch-webot/src/tasks.ts) |
| Cordis 裁剪与注入补丁 | [webot/scratch-webot/cordis.patch.yml](webot/scratch-webot/cordis.patch.yml) |
| macOS CUA Helper 挂载配置 | [webot/scratch-webot/cua.patch.yml](webot/scratch-webot/cua.patch.yml) |
| Vision OCR CLI | [native/ocr/main.swift](native/ocr/main.swift)、[native/ocr/build.sh](native/ocr/build.sh) |
| GitHub Actions macOS 工作流 | [.github/workflows/build-desktop.yml](.github/workflows/build-desktop.yml) |
| 桌面端独立打包模板与脚本 | [webot/apps/desktop/.env.macos.example](webot/apps/desktop/.env.macos.example)、[webot/apps/desktop/scripts/desktop-package-environment.mjs](webot/apps/desktop/scripts/desktop-package-environment.mjs)、[webot/apps/desktop/scripts/electron-builder-config.mjs](webot/apps/desktop/scripts/electron-builder-config.mjs)、[webot/apps/desktop/scripts/package-macos.ts](webot/apps/desktop/scripts/package-macos.ts)、[webot/apps/desktop/scripts/package-target.ts](webot/apps/desktop/scripts/package-target.ts) |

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
| Electron 桌面应用与上游打包细节 | [webot/apps/desktop/README.zh.md](webot/apps/desktop/README.zh.md)、[webot/apps/desktop/packaging/README.zh.md](webot/apps/desktop/packaging/README.zh.md) |
| 通用用户指南索引 | [webot/docs/user/index.zh.md](webot/docs/user/index.zh.md) |

## 常用验证命令

```sh
# 1. 编译本地 Vision OCR
cd /Users/lscho/www/webot/native/ocr && ./build.sh

# 2. 启动本地 Webot Web 控制台
cd /Users/lscho/www/webot && ./run.sh --no-open

# 3. 桌面打包预检（无签名）与核心单测（无需网络连接）
cd /Users/lscho/www/webot/webot
./node_modules/.bin/tsx apps/desktop/scripts/package-target.ts mac-arm64 --check --unsigned
./node_modules/.bin/vitest run apps/desktop/tests/desktop-package-environment.spec.ts apps/desktop/tests/macos-signature.spec.ts apps/desktop/tests/package-macos.spec.ts

# 4. 内层全量类型检查与通用测试（应在 webot/ 下按改动面选择）
cd /Users/lscho/www/webot/webot
pnpm run typecheck
pnpm run test
```
