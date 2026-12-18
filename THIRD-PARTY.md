# Todo Moe 第三方许可与致谢

Todo Moe 基于 [dongdongbh/Mindwtr](https://github.com/dongdongbh/Mindwtr)，沿用 [AGPL-3.0-only](LICENSE) 许可，保留上游版权声明与提交历史。感谢 Mindwtr 作者和各位贡献者。

## 原生玻璃

Android 玻璃效果改编自 SukiSU-Ultra、compose-miuix-ui / miuix-blur 和 AndroidLiquidGlass 的相关实现。应用随附 Apache-2.0 许可和 NOTICE。

- [完整 Apache-2.0](apps/mobile/modules/moe-glass/android/src/main/assets/moe-glass/Apache-2.0.txt)
- [NOTICE](apps/mobile/modules/moe-glass/android/src/main/assets/moe-glass/NOTICE.txt)
- [源码版本、许可归属及改动](apps/mobile/modules/moe-glass/android/src/main/assets/moe-glass/SUKISU-COMPOSE-SOURCES.md)
- [玻璃原始来源说明](apps/mobile/modules/moe-glass/android/src/main/assets/moe-glass/THIRD_PARTY.md)
- [逐文件来源清单](apps/mobile/modules/moe-glass/android/src/main/assets/moe-glass/VENDORED-SOURCES.json)

## 运行依赖

React Native、Expo、React、Reanimated、Zustand 和 AndroidX Compose 等组件遵循各自的许可。应用内可通过「设置 → 帮助与关于 → 开源许可与致谢」离线阅读许可文本。

更新移动端依赖后，在仓库根目录运行 `node scripts/moe/generate-license-notices.mjs`。脚本收集已安装运行依赖的 LICENSE、COPYING 和 NOTICE 文件，连同 AGPL 正文和玻璃组件声明生成 [离线许可清单](apps/mobile/moe/legal/notices.generated.ts)。未找到独立许可文件的组件列在「其他依赖」中。
