# Windows 构建

在仓库根目录打开 PowerShell。将 Node.js 22、Bun 和 Android SDK 分别放在 `.tools/node22`、`.tools/bun`、`.tools/android-sdk`，并让 `JAVA_HOME` 指向 JDK 17 或 21。工具版本见 [Android 构建](ANDROID-DELIVERY.md)。

```powershell
$env:TZ = 'UTC'
$env:ANDROID_HOME = (Resolve-Path .tools/android-sdk).Path
$env:ANDROID_SDK_ROOT = $env:ANDROID_HOME
$env:GRADLE_USER_HOME = Join-Path $PWD '.tools/gradle-home'
$env:BUN_INSTALL_CACHE_DIR = Join-Path $PWD '.tools/bun-cache'
$env:BUN_BIN = (Resolve-Path .tools/bun/bun.exe).Path
$env:Path = "$PWD\.tools\node22;$PWD\.tools\bun;$env:JAVA_HOME\bin;$env:Path"

bun install --frozen-lockfile
node --test scripts/moe/verify-query-string.test.cjs
node scripts/moe/build-android.mjs --check
node scripts/moe/build-android.mjs --variant development --version-code 1
```

## 常见问题

- **找不到 bunx**。确认 `bunx.exe` 与 `bun.exe` 在同一目录。依赖安装卡在缓存检查时，运行 `bun install --frozen-lockfile --no-cache`。
- **Ninja 报路径过长**。运行 `.\scripts\moe\prepare-windows-ninja.ps1`，将项目内 CMake 使用的 Ninja 更新到 1.13.2。脚本会核对下载文件的 SHA-256 并备份原文件。
- **已有 android 目录缺少生成标记**。先保留其中的原生改动，在新的工作树中构建。需要长期维护的改动放到 Expo 插件或原生模块。
- **日期用例或计时用例超时**。设置当前进程的 `TZ=UTC`，等原生编译结束后单独运行 `bun run --filter mobile test`。
