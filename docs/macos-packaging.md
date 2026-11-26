# macOS 桌面端打包与发布指南

Webot 桌面应用位于 `webot/apps/desktop/`，使用 Electron 与 `electron-builder` 构建，只针对 **macOS Apple Silicon（`arm64`）** 提供自动化打包与 GitHub Release 流水线。

## 1. GitHub Actions 自动流水线

工作流文件位于 [.github/workflows/build-desktop.yml](../.github/workflows/build-desktop.yml)，运行环境为 GitHub 托管的 `macos-15`。

### 触发方式

1. **手动触发（`workflow_dispatch`）**：
   - `version`：可选构建版本号（留空时读取 `webot/package.json` 的 `version`）。
   - `skip_notarization`：跳过 Apple 公证，仅做 Developer ID 签名（调试用，Tag 发布禁止启用）。
   - `unsigned`：无 Apple 凭据下执行未签名构建（调试用，Tag 发布禁止启用）。
2. **Tag 触发（`push` `v*`）**：
   - 自动以签名 + Apple 公证模式执行完整打包，并在打包完成后自动通过 `release` 任务创建或更新对应 GitHub Release，附件包含 `.dmg`、`.zip` 与 `.zip.blockmap`。

### 关键执行步骤

1. 读取或推导 `build_version`，并校验 Tag 发布不得启用 `unsigned` 或 `skip_notarization`。
2. 设置 `pnpm@11.28.5` 与 Node `24`，在 `webot/` 目录执行 `pnpm install --frozen-lockfile`。
3. 如启用签名：从 GitHub Secrets / Variables 解码 `.p12` 证书和 `.p8` API Key 到 `$RUNNER_TEMP`，动态生成 gitignored 临时配置文件 `webot/apps/desktop/.env.macos`（并在末尾 `if: always()` 步骤强制清理所有临时凭据文件）。
4. 运行预检命令：`pnpm run package:desktop:mac:arm64 -- --check ...`。
5. 当启用完整签名与公证且 `@webot/cli` 依赖 `@webot/cua-bundle` 时，先执行 `scripts/cua-helper/package.ts` 与 `stage.ts`，生成并公证内嵌的 `Webot Computer Use.app`。
6. 执行 `pnpm run package:desktop:mac:arm64` 产出安装包，并将 `.dmg`、`.zip`、`.zip.blockmap` 上传为 Workflow Artifact（`webot-macos-arm64`）。

## 2. GitHub Secrets 与 Variables 配置

本工作流采用与 `/Users/lscho/www/huanhua/client` 一致的 GitHub Secrets / Variables 命名规范。使用正式签名与公证前，请在仓库 **Settings > Secrets and variables > Actions** 配置以下项：

### Secrets

| 名称 | 说明 |
|---|---|
| `APPLE_CERTIFICATE` | Base64 编码的 Developer ID Application `.p12` 证书内容 |
| `APPLE_CERTIFICATE_PASSWORD` | 导出 `.p12` 证书时设置的密码 |
| `APPLE_API_KEY_P8` | App Store Connect API Key（支持 Base64 编码或原始 `.p8` PEM 文本） |

### Variables

| 名称 | 说明 |
|---|---|
| `APPLE_SIGNING_IDENTITY` | 签名证书名称（如 `Developer ID Application: Alice (TEAMID1234)`；工作流会自动剥离 `Developer ID Application: ` 前缀并提取末尾括号中的 10 位 Team ID） |
| `APPLE_API_KEY` | App Store Connect API Key ID（自动写入 `.env.macos` 的 `APPLE_API_KEY_ID`） |
| `APPLE_API_ISSUER` | App Store Connect Issuer ID（UUID） |
| `APPLE_TEAM_ID` | 可选；当签名名称末尾未包含 `(TEAMID1234)` 时用于显式指定 10 位大写字母数字 Team ID |
| `WEBOT_DESKTOP_APP_ID` | 可选；应用 Bundle ID，默认 `com.lscho.webot` |

> 在尚未配置 Apple 凭据时，可通过手动触发 `Build macOS Desktop` 并勾选 `unsigned: true` 验证依赖安装、运行时装配与未签名捆绑流程。

## 3. 独立无更新服务器模式（GitHub Release 分发）

上游桌面打包脚本默认强依赖内部下载域名与强制更新策略服务。为适配 GitHub Release 独立分发，项目在打包脚本中新增了显式关闭开关：

- `WEBOT_DESKTOP_AUTO_UPDATE_ENV=disabled`：跳过自动更新 feed/bucket 配置校验、跳过 `app-update.yml` 写入与更新元数据产物校验，生成 `publish: null` 的配置并跳过 `writeReleaseRecord`。
- `WEBOT_DESKTOP_MANDATORY_UPDATE_DISABLED=1`：跳过强制更新策略服务 origin 校验，使应用以无强制更新策略的独立桌面端运行（与 `webot/apps/desktop/src/main.ts` 既有的缺省分支兼容）。

该配置在工作流中自动写入 `.env.macos`；若在本机进行签名打包，可参照 [webot/apps/desktop/.env.macos.example](../webot/apps/desktop/.env.macos.example) 复制为 `.env.macos` 后使用。

## 4. 版本号规范

`webot/apps/desktop/scripts/desktop-build-version.mjs` 对 `--build-version`（以及 `v*` Tag 去掉前缀 `v` 后的版本）有严格校验：

- 必须等于 `webot/package.json` 的当前 `version`（例如当前为 `0.2.3-alpha.2`，对应 Tag `v0.2.3-alpha.2`）；
- 或者在其基础上追加扩展后缀：
  - 预发布基线可追加后缀，如 `0.2.3-alpha.2.1` 或 `0.2.3-alpha.2.20261126.1`；
  - 稳定版基线须使用 `-test.<suffix>` 形式。
- 若需要发布全新版本号（例如 `0.3.0`），需先通过 `webot/` 下的版本发布工具同步更新各包清单版本并提交后再打 `v0.3.0` Tag。

## 5. 本地验证命令

在 `webot/` 目录可随时执行不依赖网络的单元测试与工具链预检：

```sh
cd /Users/lscho/www/webot/webot

# 工具链与未签名打包预检
./node_modules/.bin/tsx apps/desktop/scripts/package-target.ts mac-arm64 --check --unsigned

# 桌面端打包环境、签名配置与 CUA Helper 单测
./node_modules/.bin/vitest run \
  apps/desktop/tests/desktop-package-environment.spec.ts \
  apps/desktop/tests/desktop-policy-environment.spec.ts \
  apps/desktop/tests/macos-signature.spec.ts \
  apps/desktop/tests/package-macos.spec.ts \
  apps/desktop/tests/package-target.spec.ts \
  apps/desktop/tests/package-target-stages.spec.ts \
  apps/desktop/tests/desktop-build-version.spec.ts \
  apps/desktop/tests/desktop-build-commit.spec.ts \
  scripts/cua-helper/package.spec.ts \
  scripts/cua-helper/payload.spec.ts
```
