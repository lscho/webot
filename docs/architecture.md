# Webot 架构与安全护栏

## 1. 整体结构：Harness + 应用控制层

Webot 已完全脱离上游独立演进，仓库由外层原生工具/文档工程与内层 `@webot/*` pnpm workspace 共同构成：

- **通用工作区与界面层（`webot/packages/`）**：
  - `@webot/workspace`：扩展 `WorkspaceRecord` 与 `Workspace` 实体支持可选 `targetApp?: WorkspaceTargetApp`（`{ id, name, bundleId?, path?, executablePath? }`）。
  - `@webot/api-workspace-controller`：在主机侧提供 macOS 运行中与已安装桌面应用扫描（`listAvailableApps` / `listAvailableControlApps`）以及受管应用项目目录创建（`createForApp` / `prepareAppProjectDirectory`）。
  - `@webot/client-ui-workspace`：默认打开应用选择器（`AppPickerModal`），并在侧栏分组行、下拉选择器及悬停卡片展示绑定应用图标与信息，同时保留「选择本地文件夹…」高级入口。
- **Web 运行时装配与控制插件（`webot/scratch-webot/` + `run.sh`）**：
  - 负责挂载 macOS CUA 后端与项目级隔离护栏插件 `webot-app-control`。
- **本地视觉辅助（`native/ocr/` + `helper/`）**：
  - `native/ocr/`：基于 Apple Vision 框架输出每行文字与像素坐标的本地 CLI。
  - `helper/Webot Computer Use Dev.app`：本地预签名 macOS CUA Helper，承载辅助功能与屏幕录制 TCC 授权。

---

## 2. 项目即目标应用（Workspace = Target App）

为什么不直接把 `.app` 包路径注册成 `Workspace.path`？

1. `WorkingDirectoryService`、`AGENTS.md` 及文件侧栏都要求项目根目录是一个可读写文件夹；
2. `WorkspaceRegistry` 以 `realpath(path)` 做全局 1:1 唯一索引，若直接指向 `/Applications/Foo.app` 将无法为同一应用建立多个工作流项目（如「日常回复」「群发整理」）。

因此 Webot 为每个应用控制项目在 `$WEBOT_HOME/projects/<slug>`（默认 `~/.webot/projects/<slug>`）分配独立目录并写入：

- `.webot/app.json`：记录绑定目标应用元信息（`targetApp`）与创建时间；
- `AGENTS.md`：包含目标应用名称、Bundle ID、AX 优先原则、人工确认与任务保存说明；
- `.webot/tasks.json`：存放该应用项目下的自然语言自动化任务（由 `tasks.ts` 按需读写）。

---

## 3. 运行时启动链与 Patch 叠加

执行 [../run.sh](../run.sh) 时完成以下环境隔离与配置加载：

1. **环境变量隔离**：
   - `WEBOT_HOME="$HOME/.webot"`
   - `WEBOT_AGENTS_HOME="$HOME/.webot/agents"`
   - `WEBOT_TASKS="$HOME/.webot/tasks.json"`
   确保会话、密钥配置、应用项目与默认任务目录不会污染其他本地 Agent 目录。
2. **Overlay 补丁加载**：
   - `cordis.patch.yml`：关闭云端推荐（`action-cards`、`creation-recommendations`、`plugin-recommendations`）与云端会话日志上报，注入 `webot-app-control`（`webot/scratch-webot/src/plugin.ts`）。
   - `cua.patch.yml`：注入 `cua-provider-registry`（`@webot/computer-use`）与 `cua-macos`（`@webot/cua-macos`），启用 **`agentPreset: ptc`** 让 Agent 具备持久化 `cua_run_code` 编程接口，并指向本地 Dev Helper。

桌面端应用（`@webot/desktop`）通过 `@webot/cua-bundle` 挂载 CUA 能力，并共享同一套 `@webot/api-workspace-controller` 与 `@webot/client-ui-workspace` 项目模型。

---

## 4. `webot-app-control` 隔离守卫与人工确认

[webot/scratch-webot/src/plugin.ts](../webot/scratch-webot/src/plugin.ts) 注册插件 `webot-app-control`，在每个会话创建（`agent/created`）时按当前工作目录解析绑定关系（优先读取 `workspaceRegistry.resolveByPath(cwd)`，回退读取 `<cwd>/.webot/app.json`）：

1. **按项目作用域注入提示词与同步守卫**：
   - 为绑定了 `targetApp` 的 Agent 注册独立的 `systemPrompt` 段，指明目标应用的推荐 selector（`bundleId ?? path ?? id`）、AX 优先规则、截图 + OCR 兜底及人工确认流程；
   - 在 `agent.ctx.tools.guard` 中安装同步拦截器：当 `cua_run_code` 或 `cua` 内部调用 `getApp` 时校验 `selector` 是否匹配本项目 `targetApp`（匹配 `id`、`bundleId`、`name` 或 `path`），越界请求会立即返回 `WEBOT_PROJECT_APP_MISMATCH`。
2. **人工审批机制（`webot_confirm_action`）**：
   - 通过 `ctx.get('userQuestions').ask` 发起结构化 `intent: { kind: 'approval' }` 审批卡片；
   - 向用户完整展示拟执行动作、目标对象及详细内容，只有人工明确批准才返回 `{ approved: true }`。
3. **高分辨率视觉与本地 OCR（`webot_ocr_file`）**：
   - 调用 `WEBOT_OCR`（默认 `/Users/lscho/www/webot/bin/webot-ocr`）提取截图文本行与像素坐标，作为 AX Tree 无法覆盖场景的补充定位手段。
4. **项目级自动化任务（`.webot/tasks.json`）**：
   - `webot_task_save` / `webot_task_list` / `webot_task_get` / `webot_task_delete` 优先读写当前绑定项目下的 `<cwd>/.webot/tasks.json`，未绑定项目时回退至 `$WEBOT_TASKS`（`~/.webot/tasks.json`）。
