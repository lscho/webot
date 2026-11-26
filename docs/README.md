# Webot 项目文档

本目录存放 **Webot 项目定制层与发布运维** 文档，说明外层启动脚本、原生组件、微信自动化插件与 macOS GitHub Actions 打包流程。

底层通用智能体框架（`@webot/*` Cordis 插件体系、会话格式、核心包 API 等）由内层基线仓库维护，位于 [../webot/docs/](../webot/docs/)；面向 AI Coding Agent 的全仓文档导航见 [../AGENTS.md](../AGENTS.md)。

## 文档列表

| 文档 | 内容说明 |
|---|---|
| [架构与模块说明](architecture.md) | 仓库双层结构、Cordis 配置叠加、微信插件护栏与状态隔离机制 |
| [macOS 环境搭建与权限指南](macos-setup-and-permissions.md) | 本地工具链、`webot-ocr` 编译、`Webot Computer Use Dev.app` 签名与 TCC 权限 |
| [macOS 桌面端打包与发布指南](macos-packaging.md) | GitHub Actions 自动打包、Apple 凭据配置、独立无更新服务器模式与版本规则 |
| [上游基线记录](../UPSTREAM.md) | `deepseek-harness` 锁定版本、非插件目录源码补丁与离线依赖记录 |
