# 构建 Todo Moe Android

使用 Node.js 22、[仓库指定的 Bun](../../.bun-version)、JDK 17 或 21，以及 Android SDK 36、Build Tools 36.0.0、NDK 27.1.12297006 和 CMake 3.22.1。设置 `JAVA_HOME` 和 `ANDROID_HOME`。Windows 用户可参考 [PowerShell 配置](WINDOWS-BUILD.md)。

## 本地构建

在仓库根目录运行以下命令。开发版用测试证书签名，可以直接安装。

```sh
bun install --frozen-lockfile
node scripts/moe/build-android.mjs --check
node scripts/moe/build-android.mjs --variant development --version-code 1
```

默认架构为 `arm64-v8a`。需要兼容 32 位时，追加 `--archs arm64-v8a,armeabi-v7a`。切换渠道时顺序构建，两者共用生成的 Android 工程。脚本只接管带 `.todo-moe-generated.json` 标记的工程。

输出目录为 `build/moe/<渠道>-<版本代码>-<提交前12位>/`，包含 APK、`build-manifest.json` 和 `SHA256SUMS`。脚本会检查 APK 的包名、版本、内嵌配置、启动图和开发版签名。

## 准备正式版

1. 更新 [品牌版本](../../apps/mobile/moe/brand/config.json)、移动端 `package.json`、`app.json` 与锁文件，按[版本索引](docs/versions/README.md)补充更新说明。
2. 提交改动后从干净工作树构建无签名 APK，例如 `node scripts/moe/build-android.mjs --variant stable --version-code 66`。正式版的版本代码要高于所有已用的 Stable 标签、草稿和发行版。
3. PR 的 [moe-check](../../.github/workflows/moe-check.yml) 执行类型检查、lint、测试和数据结构检查，再构建 Dev APK，检查原生库的 16 KB 对齐并运行 Android 单元测试。

## 签名与发布

合并后，在 `main` 上手动运行 [moe-release-android.yml](../../.github/workflows/moe-release-android.yml)。传入合并后完整的 `approved_sha` 和 `version_code`。工作流重新构建，在 `todo-moe-signing` 中签名并核对证书，在 `todo-moe-publish` 中创建 `moe-v<版本>-vc<版本代码>`。默认创建草稿，`publish` 控制公开发布。

签名环境使用四项密钥配置 `MOE_KEYSTORE_BASE64`、`MOE_KEYSTORE_PASSWORD`、`MOE_KEY_ALIAS`、`MOE_KEY_PASSWORD`，以及证书指纹变量 `MOE_CERT_SHA256`。

如需继续发布同一份已签名产物，在 [moe-publish-existing.yml](../../.github/workflows/moe-publish-existing.yml) 中填写原来的提交、版本代码及 `signed_run_id`。先查看预览，确认 APK、校验值和更新内容后再公开。
