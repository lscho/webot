# macOS 桌面应用打包与 GitHub Actions 发布

Webot 桌面端（Electron）支持 **GitHub Actions 云端发布流水线**与**本地独立打包**两种方式。完整脚本位于 `webot/apps/desktop/scripts/`，环境变量模板位于 [webot/apps/desktop/.env.macos.example](../webot/apps/desktop/.env.macos.example)。

---

## 1. GitHub Actions 流水线

工作流文件：[.github/workflows/build-desktop.yml](../.github/workflows/build-desktop.yml)

### 触发条件

- 推送 `desktop-v*` Tag 时自动触发（`workflow_dispatch` 也支持传入 `version` / `skip_signing` 参数手动触发）。
- Tag 或输入的 `version` 会同步写入 Electron 目标版本与安装包命名（详见工作流解析逻辑与 `apps/desktop/scripts/package-target.ts`）。

### Runner 与构建步骤概要

- 运行环境：`macos-latest`（Apple Silicon `arm64`）、Node `24`、pnpm `11.28.5`。
- 依赖与产物：在 `webot/` 下安装依赖、编译产物，并可选打包生成 macOS `.dmg` 与 `.zip`。
- 未设置更新服务器时走独立安装包模式（不开启自动更新 feed，不要求远程发布服务端点）。

---

## 2. Apple 签名与公证凭据映射

在启用签名和公证打包时，通过 GitHub Secrets / Repository Variables 或本地 `.env.macos` 注入：

| 变量名 | 用途说明 |
|---|---|
| `APPLE_CERTIFICATE` / `APPLE_CERTIFICATE_PASSWORD` | `.p12` Developer ID 证书（Base64）与密码 |
| `APPLE_SIGNING_IDENTITY` | macOS 代码签名证书名称 |
| `APPLE_ID` / `APPLE_APP_SPECIFIC_PASSWORD` / `APPLE_TEAM_ID` | Apple ID 公证凭据（或使用 App Store Connect API Key：`APPLE_API_KEY`、`APPLE_API_KEY_ID`、`APPLE_API_ISSUER`） |
| `CSC_LINK` / `CSC_KEY_PASSWORD` | electron-builder 兼容证书变量映射（由打包脚本自动规范化） |

> [!CAUTION]
> 切勿将 `.env.macos`、`*.p12`、`*.p8` 或任何真实凭据/Token 提交到 Git 仓库。

---

## 3. 本地预检与测试命令

在改动桌面端打包脚本或原生 Helper 配置后，在 `webot/` 目录下运行无签名预检和单测：

```sh
cd /Users/lscho/www/webot/webot

# 检查 mac-arm64 打包产物列表与配置（不签名）
./node_modules/.bin/tsx apps/desktop/scripts/package-target.ts mac-arm64 --check --unsigned

# 运行打包环境解析与签名脚本单测
./node_modules/.bin/vitest run \
  apps/desktop/tests/desktop-package-environment.spec.ts \
  apps/desktop/tests/macos-signature.spec.ts \
  apps/desktop/tests/package-macos.spec.ts
```

进一步了解 `@webot/desktop` 的多目标与签名脚本内部结构，可参阅：

- [webot/apps/desktop/README.zh.md](../webot/apps/desktop/README.zh.md)
- [webot/apps/desktop/packaging/README.zh.md](../webot/apps/desktop/packaging/README.zh.md)
