# macOS 本地环境搭建与权限指南

本文介绍如何在 macOS 本机搭建 Webot 开发与运行环境，包括 Node 工具链、Vision OCR CLI 编译、`Webot Computer Use Dev.app` 构建重签以及一次性 TCC 系统权限授权。

## 1. 环境前置要求

- **操作系统**：macOS（微信控制与 Vision OCR 依赖 macOS 原生能力）
- **Node.js**：要求 `^24.22.3 || >=26.13.1`（`run.sh` 默认将 `/opt/homebrew/opt/node@24/bin` 加入 `PATH`）
- **包管理器**：`pnpm@11.28.5`（对应 `webot/package.json` 的 `packageManager` 声明）
- **Apple 工具链**：Xcode Command Line Tools（用于编译 Swift OCR 与 CUA Helper）

在 `webot/` 目录下安装锁定依赖：

```sh
cd /Users/lscho/www/webot/webot
pnpm install --frozen-lockfile
```

> 若本地无法访问 `cdn.sheetjs.com` 导致 `xlsx@0.20.3` 拉取失败，请参照 [UPSTREAM.md](../UPSTREAM.md) 的依赖说明准备离线 store 缓存或使用可访问 CDN 的网络。

## 2. 编译本地 Vision OCR CLI

`native/ocr/main.swift` 使用 Apple `Vision` 框架（`VNRecognizeTextRequest`，`.accurate` 模式，识别语言 `zh-Hans` 与 `en-US`）将微信窗口截图解析为带像素坐标的 JSON。

编译命令：

```sh
cd /Users/lscho/www/webot/native/ocr
./build.sh
```

脚本会编译出 `/Users/lscho/www/webot/bin/webot-ocr` 并执行 ad-hoc 签名。`webot-ocr` 仅读取图片文件并输出 JSON，不需要申请任何 TCC 隐私权限；若需要将二进制放在其他路径，可在启动时设置 `WEBOT_OCR=/path/to/webot-ocr`。

## 3. 构建并重签名 CUA Helper

本地开发运行使用的 Helper 路径配置在 `webot/scratch-webot/cua.patch.yml`：

```text
/Users/lscho/www/webot/helper/Webot Computer Use Dev.app/Contents/MacOS/webot-cua-native
```

构建开发版应用包并复制到 `helper/`：

```sh
cd /Users/lscho/www/webot/webot/packages/experimental/cua-macos/native
xcrun python3 build_app.py --variant dev
```

完成后使用本机固定的 **Apple Development** 证书对 `/Users/lscho/www/webot/helper/Webot Computer Use Dev.app` 执行深度重签名（详见 [UPSTREAM.md](../UPSTREAM.md)）。**不要只做 ad-hoc 签名**，否则每次重新构建都会改变应用 `cdhash`，导致系统隐私授权失效并需要重新授权。

## 4. 授予一次性 macOS TCC 权限

`Webot Computer Use Dev.app` 需要两项系统权限：

1. **辅助功能（Accessibility）**（在部分 macOS 新版本设置界面中可能显示为 **设备控制和数据访问**）
2. **屏幕录制（Screen Recording）**

授权注意事项：

- 必须授权给 `Webot Computer Use Dev.app` 本身，而不是终端应用（Terminal / iTerm / IDE）或 `node` 进程。
- 在 Webot 会话内，可让智能体直接执行 `webot_permissions`（如 `action=request`、`permission=accessibility` 或 `screenRecording`）触发系统授权引导，或通过 `action=open` 打开系统设置对应面板。
- 完成勾选后，如果系统依然提示缺少权限，请退出并重新打开微信以及 Helper 进程。

## 5. 运行与隔离目录说明

启动服务：

```sh
cd /Users/lscho/www/webot
./run.sh --no-open
```

`run.sh` 会自动管理以下本地路径（与个人通用配置完全隔离）：

- `~/.webot/`：`WEBOT_HOME`，保存会话、profile、设置与存储。
- `~/.webot/agents/`：`WEBOT_AGENTS_HOME`，保存 Webot 自身 Agent 技能与指令。
- `~/.webot/tasks.json`：`WEBOT_TASKS`，保存通过 `webot_task_save` 创建的自然语言任务定义（`0600` 权限）。
- `~/.webot/.env`：存放 `MAGPIE_GATEWAY_KEY` 等模型接入环境变量。
- `~/.webot/profiles/web/cordis.patch.yml`：配置网关地址与默认模型。

启动后访问终端输出的地址 `http://127.0.0.1:47321/?token=...`，如需修改端口可运行：

```sh
WEBOT_PORT=48000 ./run.sh --no-open
```
