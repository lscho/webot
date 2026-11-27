# Webot 文档导航

根目录 [docs/](README.md) 记录 Webot **通用桌面应用控制架构、macOS 本地开发环境与桌面端构建打包指南**；核心 `@webot/*` Harness 架构与内部包规范位于 [webot/docs/](../webot/docs/AGENTS.md)。

## 1. Webot 应用控制与工程文档

| 文档 | 内容摘要 |
|---|---|
| [../README.md](../README.md) | 项目定位、通用应用控制启动方式与工具能力总览 |
| [../AGENTS.md](../AGENTS.md) | 独立仓库约束、状态隔离、安全护栏与常用验证命令 |
| [architecture.md](architecture.md) | 应用绑定项目模型（Workspace = Target App）、运行时补丁、项目作用域守卫、人工确认与任务存储 |
| [macos-setup-and-permissions.md](macos-setup-and-permissions.md) | Node/pnpm/Swift 工具链、`webot-ocr` 编译、Dev Helper 签名及 macOS TCC 权限说明 |
| [macos-packaging.md](macos-packaging.md) | GitHub Actions macOS 工作流、Apple 凭据配置、独立打包模式与版本号规范 |
| [../UPSTREAM.md](../UPSTREAM.md) | 历史分叉起点说明、已脱离上游声明与离线构建注意事项 |

## 2. `@webot/*` 核心 Harness 参考（`webot/docs/`）

改动多端协议、Cordis 生命周期、工具管线、持久化、桌面宿主或测试基础设施时，进一步查阅：

- [webot/AGENTS.md](../webot/AGENTS.md) 与 [webot/docs/AGENTS.md](../webot/docs/AGENTS.md)
- [webot/docs/architecture.zh.md](../webot/docs/architecture.zh.md)
- [webot/docs/development.zh.md](../webot/docs/development.zh.md)
- [webot/docs/testing.zh.md](../webot/docs/testing.zh.md)
- [webot/apps/desktop/README.zh.md](../webot/apps/desktop/README.zh.md)
