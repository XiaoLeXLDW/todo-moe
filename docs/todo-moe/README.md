# Todo Moe Android 开发

Todo Moe 使用 Mindwtr 的任务模型。文件夹、清单、分组分别对应 `Area`、`Project`、`Section`，检查项保存在任务内。

| 要改什么 | 从哪里开始 |
| --- | --- |
| 任务、备份与同步 | [数据模型](../../CONTEXT.md) · [核心代码](../../packages/core/src) |
| 导航、界面与完成反馈 | [移动端组件](../../apps/mobile/moe/README.md) · [原生玻璃效果](GLASS.md) |
| 包名、深链与渠道 | [应用身份](IDENTITY-AUDIT.md) |
| 构建与发布 | [Android 构建](ANDROID-DELIVERY.md) · [Windows 环境](WINDOWS-BUILD.md) · [版本记录](docs/versions/README.md) |

在仓库根目录运行 `bun install --frozen-lockfile` 安装依赖。更新运行依赖后，用 `node scripts/moe/generate-license-notices.mjs` 刷新应用内的许可文本。

合入上游更新时使用 [moe-sync-upstream.yml](../../.github/workflows/moe-sync-upstream.yml)。先选择目标版本查看差异，再用 `apply` 创建同步 PR，保留上游提交历史。
