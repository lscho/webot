# macOS 本地开发与权限配置

## 1. 运行环境要求

- **操作系统**：macOS（Apple Silicon `arm64` 为主要验证目标）
- **Node.js**：`24.22.3`（例如 Homebrew 安装位于 `/opt/homebrew/opt/node@24/bin`）
- **pnpm**：`11.28.5`
- **Xcode Command Line Tools**：提供 `swiftc` 以编译本地 OCR CLI 与 macOS Helper，同时系统自带 `osascript`（JXA）用于桌面应用发现。

验证基础工具链：

```sh
node -v
pnpm -v
swiftc --version
```

---

## 2. 编译本地 Apple Vision OCR (`webot-ocr`)

```sh
cd /Users/lscho/www/webot/native/ocr && ./build.sh
```

[native/ocr/build.sh](../native/ocr/build.sh) 使用 `swiftc -O` 编译 [native/ocr/main.swift](../native/ocr/main.swift)，产出 `/Users/lscho/www/webot/bin/webot-ocr` 并执行轻量版本自检。也可通过环境变量 `WEBOT_OCR` 覆盖默认二进制路径。

---

## 3. macOS 权限（TCC）与签名注意事项

### Dev Helper（Web 开发模式）

[webot/scratch-webot/cua.patch.yml](../webot/scratch-webot/cua.patch.yml) 将 `cua-macos` 的 `helperPath` 指向：

- `/Users/lscho/www/webot/helper/Webot Computer Use Dev.app/Contents/MacOS/webot-cua-native`

该 `.app` 已使用本地 `Apple Development` 证书签名，便于系统稳定性识别同一身份。若需要查看或重编原生 Helper 源码，见 [webot/packages/experimental/cua-macos/native/README.zh.md](../webot/packages/experimental/cua-macos/native/README.zh.md)。

> [!IMPORTANT]
> 修改或重编译 `Webot Computer Use Dev.app` 时务必保留同一个 `Apple Development` 签名身份。若更换了 Bundle Identifier、签名证书或退回 `ad-hoc` 签名，macOS TCC 可能要求重新开启权限授权。

### 必备系统权限

操控桌面应用前，需要在「系统设置 → 隐私与安全性」中确保相关宿主/Helper 拥有：

1. **辅助功能（Accessibility）**：读取并点击 AX Tree 控件、发送窗口与键盘事件；
2. **屏幕录制（Screen Recording）**：捕获目标应用窗口截图（供多模态观察与 `webot_ocr_file` 识别使用）；
3. **应用级 CUA 授权（Runtime Consent）**：首次在会话中访问某个具体桌面应用（`cua.getApp`）时，界面会提示确认是否允许本次会话操控该应用，批准状态由 `@webot/cua` 的 `ApplicationAccess` 管理。

在 Webot 对话中也可调用工具检查或打开权限面板：

- `webot_permissions`（`action=status | request | open`）
- `webot_status`

### 应用发现无需额外 TCC

Webot 在「选择要控制的应用」模态框中通过 `/usr/bin/osascript -l JavaScript` 调用 `AppKit` `NSWorkspace.sharedWorkspace.runningApplications` 与 `/Applications`、`/System/Applications`、`~/Applications` 列举应用及其 32×32 PNG 图标，不触发辅助功能或屏幕录制系统弹窗。

---

## 4. 本地运行与状态目录

```sh
cd /Users/lscho/www/webot && ./run.sh
```

运行时数据默认落在 `$HOME/.webot`：

- `~/.webot/agents/`：Agent 注册与会话存储（`WEBOT_AGENTS_HOME`）
- `~/.webot/projects/<slug>/`：每个受管应用项目的隔离目录（含 `.webot/app.json`、`.webot/tasks.json`、`AGENTS.md`）
- `~/.webot/tasks.json`：未绑定项目时的回退任务存储（`WEBOT_TASKS`）
- `~/.webot/logs/` 等桌面端/服务端日志

> 若在本机同时安装了其他 Agent CLI，请保持通过 `./run.sh` 或显式设置的 `WEBOT_HOME` 运行 Webot，以保持状态完全隔离。
