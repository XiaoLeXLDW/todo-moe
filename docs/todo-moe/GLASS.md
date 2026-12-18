# Android 玻璃效果

[界面层](../../apps/mobile/moe/glass) 选择效果和颜色，[moe-glass](../../apps/mobile/modules/moe-glass) 负责背景采样、模糊、折射与绘制。底栏把选中的标签回传给 React Native，由应用执行导航。

| 设备能力 | 显示方式 |
| --- | --- |
| Android 13 及以上 | 可用原生模糊和液态折射 |
| Android 12 | 使用柔和模糊 |
| 更低版本或原生模块不可用 | 使用实色背景 |

开启减少动画时，液态效果降为柔和。设置为关闭时停止采样。

## 接入与调试

- 底栏使用 `NativeLiquidTabBar`，面板使用 `GlassSurface`。背景由 `HardwareBackdropScene` 共享，前景文字和触控保留在各自的组件中。
- `lensState` 依次传入启用状态、中心坐标、宽高、按压进度和两个方向的速度。坐标与尺寸按组件宽高归一化。页面不可见时关闭 `samplingEnabled`。
- 在 Dev 打开 `todomoe-dev://moe-glass-lab`，滚动彩色背景，切换深浅色并拖动底栏，检查透镜位置、遮挡和降级效果。
- 生成 Android 工程后，在 `apps/mobile/android` 下运行 `./gradlew :moe-glass:testReleaseUnitTest`。Windows 使用 `.\gradlew.bat`。

第三方源码和许可见 [THIRD-PARTY.md](../../THIRD-PARTY.md)。
