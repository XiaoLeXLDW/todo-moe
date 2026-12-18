# Todo Moe 家族图标

V2 的主图是清单板贴纸，右下使用系列通用的独立猫娘 Logo。108dp 自适应图层使用 432×432 像素，中心 72dp 为桌面视窗。18dp 角标贴纸的半开像素边界是 [241, 239, 313, 318)。背景 A 在 18–90dp 从 #2C363F 渐变至 #090E12。Android 13 起的单色图标使用透明底靶环与勾。

## 离线重建

在仓库根目录运行以下命令。

~~~powershell
node scripts/moe/brand-assets.mjs
~~~

常规 Expo 构建读取已提交的图层和锁文件内的 Jimp / Expo 插件。离线美术重建使用 Node 22 与原定稿使用的 Python 3.10、Pillow 10.0.1。Windows 默认使用 PATH 中的 python，其他平台使用 python3，也可通过 TODO_MOE_PYTHON 指定现有解释器。重建会写出五张品牌图、校验清单、Expo 的三张兼容图层、Android 五档启动图标及日夜启动画面。插件会在 Expo prebuild 生成原生目录时复用相同的角标、图层和五档回退逻辑。

## 源稿与输出

| 相对本目录的文件 | 用途 |
| --- | --- |
| v2/checklist.svg、v2/checklist-2048.png | 可编辑清单贴纸与 2048px 透明源稿 |
| v2/personal-mascot-logo-1024.png | 整个系列共用的独立猫娘 Logo |
| v2/layout.json | 主图与角标位置、固定阴影、背景采样网格、单色源稿校验值 |
| v2/target-check.xml、v2/target-check-coverage-1728.png | Android 功能矢量与其 4 倍超采样覆盖率母版，覆盖率按像素面积降采样 |
| foreground.png、background.png、monochrome.png、monochrome.svg | 432px 自适应前景、背景与单色功能图形；SVG 保留原矢量坐标 |
| icon.png | 1024px 标准图，从高分辨率合成的中央 72dp 区域取景，用于应用图标与关于页 |
| splash-icon.png | 同一构图的透明前景，Android 以 168dp 居中放进 288dp 透明画布。窗口单独响应日夜背景与 Android 12 起的系统调色板 |
| asset-manifest.json | 当前源稿、导出图及六张历史角色图的字节数和 SHA-256 |

完整前景包含角标下方的深色分隔边和微投影。在 432px 图层及五档 Android 密度上，前景与单色图层的所有可见像素中心均在 66dp 安全圆内。每个 Android 密度的方形和圆形回退都采样同一中央 72dp 视窗。

更改 v2/checklist.svg 或 v2/target-check.xml 后，美术环境可使用本机已有的 Sharp 离线刷新两张矢量栅格母版。命令为 `node scripts/moe/brand-assets.mjs --refresh-vector-masters`。默认在本项目 Node 依赖中解析 Sharp，也支持将 TODO_MOE_SHARP 指向美术环境内已有模块。只改布局、背景或更换已批准的猫娘 PNG 时使用常规重建命令即可。

## 历史素材

旧版角色图从 `family-mascot-v1-source.png` 到 `family-mascot-v6-reference.png`，校验值见 [asset-manifest.json](asset-manifest.json)。[references](references) 收录 NAT Moe 和 VBAN Receiver 的参考图与许可。
