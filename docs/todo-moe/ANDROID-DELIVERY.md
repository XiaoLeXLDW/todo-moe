# Android 工程交付与维护

发布说明、失败job恢复和默认草稿后续公开的最新入口见[发布流程补充](RELEASE-FLOW-20260912.md)。它要求固定Git版本材料，并以只读预览和原签名工件衔接发布批准。

本文件描述已写入源码的工程入口，不代表 APK 已通过实机验收、已安装或已发布。真实执行结果由本次开发台账记录。当前基线是用户 fork 的 main 快照 `0b13b85a47f18360b62f657296cfd0280bb2495c`，源码版本字段为 1.3.0；**并未把这个快照认定为稳定上游 tag**。

## 身份与品牌

| 项目 | Dev（默认） | Stable（显式） |
|---|---|---|
| APP_VARIANT | development | stable |
| 显示名 | Todo Moe Dev | Todo Moe |
| Android 包名 | io.github.xiaolexldw.todomoe.dev | io.github.xiaolexldw.todomoe |
| URI scheme | todomoe-dev | todomoe |
| 签名 | Expo Android 模板的测试密钥 | 独立保管的正式密钥，仅保护环境可用 |
| 发行 | Actions 开发产物，不创建 Release | `moe-v版本-vc整数` 稳定 Release；默认草稿 |

`apps/mobile/moe/brand/config.json` 集中名称、自有版本、仓库和上游追溯信息，`config.cjs` 提供 Node/Expo 可直接加载的身份函数及类型声明；`app.config.ts` 从真实 Git HEAD 生成 `extra.todoMoe`，记录完整 SHA、dirty、channel、versionCode。不能用环境变量伪造 HEAD。Stable 拒绝 dirty 检出，必须给出 versionCode。自有版本与上游版本各自独立。

已按用户要求参考NAT Moe和VBAN Receiver生成家族角色/清单图标，来源和提示词见 [品牌记录](BRANDING-20260911.md)。`node scripts/moe/brand-assets.mjs`从工程内生成位图源离线封装标准、自适应和单色图标，不重新生成或程序重绘角色。旧占位SVG已移除，About保留AGPL与上游来源，内部协议不作全仓改名。

上游 analytics 心跳、默认反馈地址、Dropbox app key、Expo owner/projectId 和 OTA 更新在实际 Expo 配置中关闭。只支持 Android；iOS CloudKit/Widget 插件不应用。Android 深链、快捷方式和通知动作由品牌插件处理；模块内部 Kotlin/Java 包命名空间仍保持原名。空 Dropbox 身份意味着该服务不可连接，不能仅靠替换包名声称第三方回调可用。

## Windows / CI 重建

构建依赖 Bun `.bun-version` 指定版本（当前 1.3.5）、Node 22、JDK 17（本机也接受 21并记录实际版本）、Android SDK platform 36、build-tools 36.0.0、NDK 27.1.12297006、CMake 3.22.1。CI 在 Ubuntu 24.04 通过上游 SDK 安装入口取得明确 SDK 版本。Gradle Wrapper、Expo/RN 与 npm 包按仓库和 bun.lock 锁定。工具链版本和锁文件 SHA-256 写入 manifest；尚未证明 APK 字节级可重复。

在仓库根目录打开 PowerShell；设置项目内已有 JDK / SDK / Bun 路径后：

```powershell
$env:JAVA_HOME = (Resolve-Path '.tools/jdk').Path # 改成实际 JDK 根目录
$env:ANDROID_HOME = (Resolve-Path '.tools/android-sdk').Path
$env:BUN_BIN = (Resolve-Path '.tools/bun/bun-windows-x64/bun.exe').Path
$env:Path = "$env:JAVA_HOME\bin;$(Split-Path $env:BUN_BIN);$env:Path"
$env:GRADLE_USER_HOME = Join-Path $PWD '.tools/gradle-cache'
& $env:BUN_BIN install --frozen-lockfile --no-cache
node scripts/moe/build-android.mjs --check
node scripts/moe/build-android.mjs --variant development --version-code 1
```

Windows 本机已观察到 Bun 1.3.5 的缓存 HTTP 304 等待和重复补丁问题；`--no-cache` 安装入口已验证。query-string 的兼容修复由保留的幂等 postinstall 处理，`node --test scripts/moe/verify-query-string.test.cjs` 验证实际四个移动端消费者；不能同时恢复同一内容的 patchedDependencies 登记。

输出目录为 `build/moe/development-版本代码-源码SHA前12位/`，包含 APK、`build-manifest.json` 和 `SHA256SUMS`。Dev 采用 release JS 打包加测试签名，可脱离 Metro 启动；不是 release 私钥，也不是正式发行身份。脚本用 aapt 检查实际 manifest 包名和版本，用 apksigner 验证 Dev 证书，并读取真正APK内 `assets/app.config` 校验源码、dirty、渠道、版本与品牌状态。默认只构建 arm64-v8a；多 ABI 可给 `--archs arm64-v8a,armeabi-v7a`。

实际交付从干净提交构建，构建期间冻结源码和文档写入。dirty Dev仅用于中间开发调试，不作为可由单一Git提交重建的候选；当前前后HEAD/dirty检查不证明dirty内容完全未变。RN的默认Gradle输入未完整覆盖图片、JSON及mobile外的workspace源码，因此脚本只对 `createBundleReleaseJsAndAssets` 禁用up-to-date和缓存复用，每次重新打JS包；RN自身同时传 `--reset-cache`，其他原生任务仍可增量构建。

脚本不执行 `prebuild --clean`，发现未带 Todo Moe 生成标记的现有 android/ 时停止，保护原生修改。应把可维护的原生改动放进 `modules/` 或 config plugin，并在干净工作树/新的检出重建。曾失败的首次 prebuild 需要先检查并保全 android/，再选择新的检出重建。不要直接删除未知 native 修改。

2026-09-12已实测Dev→Stable→Dev顺序切换。RN设置缓存不包含渠道环境变量，旧JSON会让生成入口引用上一渠道BuildConfig；脚本现校验生成标记及路径边界，备份后仅刷新固定autolinking.json，并在构建后验证包名。产物按AGP output-metadata.json收集，避免同目录旧APK混入。原生插件会调整依赖中的scheme，因此两渠道不得并行共享可变node_modules；当前只顺序构建。Stable无签名成品的签名块/JAR签名项也已单独核验，见[收尾记录](FOLLOWUP-20260912.md)。

连续升级测试用 versionCode 1、2、3 构建 A/B/C，并保留同一测试签名。用户明确安装授权后再运行 `adb install -r <APK>`，不能用卸载清数据掩盖升级失败，也不能加入降级参数。本脚本不会安装手机、连接云端或修改真实任务。本轮用户选择暂不启用数据同步；以后若选择启用，Dev必须使用独立测试同步目录，包名不同不能证明云端隔离。

## 工作流与稳定发布

`moe-check.yml` 执行 core/mobile 类型检查、lint、测试、schema 和本项目工程策略测试；通过后显式调用 `moe-build-android.yml` 生成 Dev APK。PR / 合并检查只拥有 contents:read；没有 secrets 继承。22 个上游商店、桌面、iOS、Docker、MCP 和其他发布/写入工作流仅允许 `dongdongbh/Mindwtr` 仓库运行；`guard-upstream-workflows.mjs` 防止遗失该边界。

上游部分日期用例写死 UTC 日期；CI 显式 `TZ=UTC`。Windows 跑这些完整回归时设置当前测试进程的 `$env:TZ='UTC'`，不是更改 Windows 系统时区。亚洲时区失败不直接归因于本次功能改动，应保留原始失败和 UTC 对照。

Dev CI 编号不使用调用方 `github.run_number`：check/sync/release 的计数器彼此独立。所有 Dev 构建使用仓库统一 `moe-android-development` 并发组，拿到锁后等待下一个 UTC 整秒，以距 2026-01-01 UTC 的秒数分配版本代码；重跑重新分配。范围超出 1..2100000000、时钟回退都失败。这里依赖 GitHub runner 的 UTC 时钟正常；不要改 epoch。GitHub 并发组最多保留一个 pending，新请求可能替换旧 pending，被取消运行不能算通过。已经安装 CI Dev 后，本地 A/B/C 要从其实际 versionCode 继续增加，不要再用示例 1/2/3 覆盖。

`moe-release-android.yml` 仅手动触发、仅 fork main。输入是已验收并合入 main 的完整 SHA 和一个高于所有既有正式 tag/草稿/发行的 versionCode。Stable 工作流全局串行。既有 tag 的版本代码包括已删除 Release 留下的 tag 都占用，不能重用来发另一个 APK；失败前没有生成 tag 时可重跑，一旦有 tag/草稿则应完成原草稿验收或分配新代码，不覆盖已有资产。公开前再次检查版本分配，并以 GitHub 创建 ref API 的不覆盖语义，把新 tag 原子绑定到批准 SHA。

维护者在 GitHub 建立 `todo-moe-signing`、`todo-moe-publish` 保护环境，并配置 required reviewers、限制 main。签名环境保存 `MOE_KEYSTORE_BASE64`、`MOE_KEYSTORE_PASSWORD`、`MOE_KEY_ALIAS`、`MOE_KEY_PASSWORD` 四项秘密；环境变量 `MOE_CERT_SHA256` 保存固定证书指纹。密钥另做离线加密备份，口令与备份分开；源码、文档和构建日志不得保存私钥或口令。本次没有创建或修改这些远程设置。

流程是确定 SHA→重验与 Dev 构建→无签名 Stable APK→签名环境批准→独立签名 job→实际 APK 包名/versionCode/versionName/证书/zipalign 检验→上传签名产物→发行环境批准→同 SHA 对应的 Release 草稿。签名 job 不安装 npm 依赖、不跑项目构建，也不执行产物附带代码；只运行受信任 workflow main 提交的 Node 内建脚本和 Android SDK。签名秘密仅在签名那个 step 的环境中出现。`publish` 默认 false；显式 true 且通过最后环境批准后才公开。

Dev 与 Stable 的包名和二进制不同。批准 Dev 测试只能证明对应源码的那部分行为，不能声称批准了尚未产生的 Stable APK。最终发布批准必须查看已签名产物 SHA-256、正式签名和未验收项。发布使用对应提交、AGPL 声明、上游 SHA、版本代码、APK 哈希和证书指纹；下载后的 APK 再核对 `SHA256SUMS`。正式升级 A→B→C、同步/恢复、通知/Widget/深链和 Obtainium 仍须设备证据。

Obtainium 建议手动添加本 fork 的 GitHub Releases，关闭预发行，Release tag 筛选 `^moe-v[0-9]+\.[0-9]+\.[0-9]+-vc[0-9]+$`，APK 筛选 `^todo-moe-.*-stable-vc[0-9]+\.apk$`。Dev 只放 Actions 工件，不进入此渠道。本次未配置或安装 Obtainium；不假定手机允许静默安装。

## 上游同步与故障恢复

`node scripts/moe/upstream.mjs discover` 读取已公开的上游稳定 Release，按语义版本选取最高的 `v?x.y.z`。可在命令末尾指定稳定 tag、对应的 40 位小写提交 SHA，或版本线（如 `1.3.x`）。目标没有匹配的稳定 Release 或 GitHub 请求失败时退出。检查时间、tag 和双方 SHA 写入 `build/moe/upstream-report.json` 及 Actions 摘要。

`node scripts/moe/upstream.mjs prepare 1.3.x` 默认沿用 React Native 的 `1.3.x` 版本线，也接受显式稳定 tag 或对应 SHA。脚本 fetch 后核对 tag 的实际提交。main 已包含目标时返回 `no-update`。复用 `moe/upstream-sync` 前会沿 Git 第一父链核对每个额外提交。合并的侧父提交必须属于当前 main 或目标 SHA 的历史，合并树必须可由两父重建。单父提交只允许脚本生成的上游品牌追溯更新。遇到多出的上游父提交、人工冲突解决或其它无法证明的内容，脚本报告相应 SHA，保留远端候选供维护者审阅。通过核对且已包含 main、目标及匹配品牌记录时，返回 `candidate-ready` 和原 SHA。需要合并时在隔离 worktree 中以 `--no-ff` 保留历史并更新品牌，返回 `prepared`。冲突时中止本次 merge 并记录文件清单及双方 SHA。

`moe-sync-upstream.yml` 启用后每日 03:23 UTC 以只读权限发现最新稳定版本并上传报告。手动运行默认也只发现。仅在 main 手动勾选 `apply` 才准备候选，用普通 push 更新 `moe/upstream-sync` 并创建或更新其 PR。若已推送但建 PR 失败，用相同 tag 或 SHA 重试即可补建。创建和编辑完成后都会回读 PR 编号与 `headRefOid`。只读验证 job 在当前 PR 的 `moe-check.yml` 运行中核对 `check`、`dev-apk / build` 均成功，并再次确认 PR 头、base 和测试合并 SHA。测试合并提交已有状态时，以该提交上的检查为准，否则核对候选头。Dev APK 从该 PR 的检查运行下载。

维护者可在 Actions 摘要及 PR 的 Checks 页查看结果。`missing` 表示等待两分钟后仍缺少归属证据或所需检查。请在该 PR 的 Checks 页确认触发情况，需要时由维护者重新触发对应 PR 检查。`approval-required` 需维护者在 PR 页审阅待批准运行。`running` 表示运行已登记，最多跟踪 120 分钟。审批或缺失的检查补齐后，可单独重跑只读验证 job。`failed` 列出失败的运行或检查，先处理该失败。`moved` 表示 PR 身份或提交已变，重新核对候选并从 prepare 开始。

手动检查可补偿定时失效。维护者每次查看 Actions 最后成功时间与 report。网络故障可重跑，冲突在隔离分支人工处理并审阅，检查失败先修复对应错误。已发布数据库不能靠旧 APK 回滚，应先导出测试/真实数据备份并按已验证恢复流程操作。

GitHub 对 `GITHUB_TOKEN` 触发的 opened、synchronize、reopened 事件保留审批，保护分支的检查取决于相应提交上的结果。[GitHub 工作流触发规则](https://docs.github.com/en/actions/concepts/security/github_token) · [GitHub 必需检查与测试合并提交](https://docs.github.com/en/pull-requests/how-tos/merge-and-close-pull-requests/troubleshooting-required-status-checks)。Android 包身份、scheme、updates 和 extra 的配置入口见 [Expo app 配置](https://docs.expo.dev/versions/latest/config/app/)。
