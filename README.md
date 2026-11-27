# Webot

Webot 是一款运行于 macOS 的**通用桌面应用自动化 Agent**，面向「每个控制项目绑定一个目标桌面应用」的工作流设计：

- **选应用即建项目**：在侧栏点击 `+`（或使用 `Mod+O` / 空状态引导）时，默认弹出桌面应用选择器，扫描本机运行中与已安装的 macOS `.app`（含应用图标与 Bundle ID），在 `~/.webot/projects/<slug>/` 下自动创建独立项目目录、`.webot/app.json`、`.webot/tasks.json` 与 `AGENTS.md`。同时保留「选择本地文件夹…」作为高级回退入口。
- **AX Tree 优先 + 视觉兜底**：通过 `@webot/cua` + `@webot/cua-macos`（`cua_run_code`）优先读取并操作 macOS Accessibility (AX) 控件树，结合高分屏截图与本地 Apple Vision OCR（`webot_ocr_file`）应对自绘或视觉控件。
- **项目级隔离与人工审批**：在绑定目标应用的会话中，运行时通过 `agent/created` 注入系统提示词并在 `tools.guard` 中校验 `cua.getApp(...)`（`WEBOT_PROJECT_APP_MISMATCH`），防止跨应用误操作；发送消息、提交表单、删除数据等不可逆外部动作前通过 `webot_confirm_action` 触发人工确认卡片。
- **自然语言自动化流程**：支持使用 `webot_task_*` 工具将用户口述的多步骤操作保存为项目内 `.webot/tasks.json` 可复用任务定义。

---

## 目录结构

| 路径 | 职责 |
|---|---|
| [run.sh](run.sh) | Web 模式启动入口：隔离运行状态于 `~/.webot`，挂载 Webot 定制补丁与 CUA 后端 |
| [AGENTS.md](AGENTS.md) | 仓库边界、独立演进约定、文档索引与常用验证命令 |
| [UPSTREAM.md](UPSTREAM.md) | 历史起点与已脱离上游声明、本地工具链与辅助组件说明 |
| [docs/](docs/README.md) | Webot 架构设计、macOS 权限配置与桌面端打包文档 |
| [native/ocr/](native/ocr/main.swift) | Apple Vision 本地 OCR 原生 CLI 源码与构建脚本 |
| [helper/](docs/macos-setup-and-permissions.md) | 已签名的 macOS CUA Helper (`Webot Computer Use Dev.app`) |
| [webot/scratch-webot/](webot/scratch-webot/src/plugin.ts) | 运行时控制插件 (`webot-app-control`)、任务存储 (`tasks.ts`) 与 `cordis`/`cua` 补丁 |
| [webot/packages/](webot/packages/README.zh.md) | 核心 Harness、Workspace 控制器、UI 组件、CUA 与多端运行时包 |
| [webot/apps/](webot/AGENTS.md) | `cli`、`web`、`desktop`、`desktop-host` 应用入口与打包工程 |

---

## 快速启动（macOS）

### 1. 编译本地 Vision OCR

```sh
cd /Users/lscho/www/webot/native/ocr && ./build.sh
```

会在 `/Users/lscho/www/webot/bin/webot-ocr` 生成本地二进制。

### 2. 启动 Webot Web 控制台

```sh
cd /Users/lscho/www/webot && ./run.sh
```

`run.sh` 会自动设置：

- `WEBOT_HOME="$HOME/.webot"`（项目根目录默认位于 `~/.webot/projects/`）
- `WEBOT_AGENTS_HOME="$HOME/.webot/agents"`
- `WEBOT_TASKS="$HOME/.webot/tasks.json"`（全局默认任务文件；应用项目优先使用 `<项目目录>/.webot/tasks.json`）

并叠加以下补丁运行 `pnpm webot --profile web`（默认端口 `47321`）：

- `--patch scratch-webot/cordis.patch.yml`：关闭云端推荐与会话上报模块，挂载 `webot-app-control` 插件。
- `--patch scratch-webot/cua.patch.yml`：挂载 `@webot/computer-use` 与 `@webot/cua-macos`（`agentPreset: ptc`，接入 `helper/Webot Computer Use Dev.app`）。

### 3. 桌面端 (`@webot/desktop`)

桌面应用同样内置 Workspace 应用选择器、`@webot/cua-bundle` 与 `@webot/cua-macos` 驱动；本地预检与签名打包参见 [docs/macos-packaging.md](docs/macos-packaging.md)。

---

## Webot 工具能力一览

除了通用 Harness 自带的文件读写、终端、`todo_write` 等基础能力外，Webot 在通用桌面控制场景下主要使用以下工具：

- **桌面控制程序运行时**：`cua_run_code`（`ptc` 模式下的持久化 `cua` 对象，支持 `getApp` / `listWindows` / `getAccessibilityTree` / `click` / `setValue` / `typeText` / `getScreenshot` 等）。
- **人工确认与安全诊断**：
  - `webot_confirm_action`：向用户弹出审批卡片确认不可逆外部动作。
  - `webot_ocr_file`：对截图执行本地 Apple Vision OCR 并返回带像素坐标的行文本。
  - `webot_permissions`：检查、请求或跳转打开 macOS 辅助功能 / 屏幕录制系统设置。
  - `webot_status`：查看当前工作区绑定、目标应用、`tasks.json` 路径、权限状态与可用工具。
- **自然语言任务管理**：`webot_task_save`、`webot_task_list`、`webot_task_get`、`webot_task_delete`。

---

## 已知边界与前提

- **macOS 权限**：需要为实际承载的宿主/Helper 授予 **辅助功能（Accessibility）** 与 **屏幕录制（Screen Recording）** 权限，并在首次操控某应用时批准 CUA 应用级授权。
- **跨平台应用发现**：当前应用枚举（`listAvailableControlApps`）针对 macOS (`NSWorkspace` + `/Applications` / `/System/Applications` / `~/Applications`) 实现；在非 macOS 环境会自动回退为空列表，仍可通过本地文件夹工作区使用。
