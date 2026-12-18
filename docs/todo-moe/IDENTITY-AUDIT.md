# Android 应用身份

| 字段 | Stable | Dev |
| --- | --- | --- |
| APP_VARIANT | `stable` | `development`（默认） |
| 应用名 | Todo Moe | Todo Moe Dev |
| 包名 | `io.github.xiaolexldw.todomoe` | `io.github.xiaolexldw.todomoe.dev` |
| 深链示例 | `todomoe://capture` | `todomoe-dev://capture` |
| 签名 | 正式证书 | 开发证书 |

[品牌配置](../../apps/mobile/moe/brand/config.json) 记录应用版本和上游来源。[Expo 配置](../../apps/mobile/app.config.ts) 根据渠道生成安装身份，将提交 SHA、工作树状态和版本代码写入 `extra.todoMoe`。

## 修改入口

- 生成包名、名称和协议使用 [config.cjs](../../apps/mobile/moe/brand/config.cjs)。运行时通过 [app-identity.ts](../../apps/mobile/lib/app-identity.ts) 解析深链，通过 [brand-text.ts](../../apps/mobile/moe/brand-text.ts) 显示应用名。
- 快捷方式、通知和桌面组件使用当前安装包的身份。切换渠道时，[原生插件](../../apps/mobile/moe/brand/with-todo-moe.cjs) 更新深链和广播动作。可用 `bun test scripts/moe` 检查生成规则。
- 两个版本各自保存本机数据。测试同步时使用独立账号或目录。Dev 第一次手动同步或更换目标时会要求确认，确认仅对当前进程有效。
