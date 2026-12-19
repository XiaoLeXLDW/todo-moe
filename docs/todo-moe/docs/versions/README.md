# Todo Moe 版本记录

[1.0.0 更新内容](1.0.0.md) · [下载最新正式版](https://github.com/XiaoLeXLDW/todo-moe/releases/latest)

| 历史版本 | 主要变化 | 安装包 |
| --- | --- | --- |
| [0.5.0](0.5.0.md) | 收件箱支持左滑和批量整理，任务编辑与清单详情在同一窗口滑入，完成礼花最高支持 120 Hz。 | [vc66](https://github.com/XiaoLeXLDW/todo-moe/releases/tag/moe-v0.5.0-vc66) |
| [0.4.2](0.4.2.md) | 勾完旧任务的最后一个检查项时，任务也会完成。撤销只恢复最后一步。 | [vc53](https://github.com/XiaoLeXLDW/todo-moe/releases/tag/moe-v0.4.2-vc53) |
| [0.4.1](0.4.1.md) | 已有检查项的普通任务也能在列表中展开和勾选。 | [vc52](https://github.com/XiaoLeXLDW/todo-moe/releases/tag/moe-v0.4.1-vc52) |
| [0.4.0](0.4.0.md) | 支持在列表中展开任务，逐项勾选并查看进度。 | [vc51](https://github.com/XiaoLeXLDW/todo-moe/releases/tag/moe-v0.4.0-vc51) |
| [0.3.1](0.3.1.md) | 统一任务与清单的左滑操作，改进完成和删除后的撤销提示。 | [vc50](https://github.com/XiaoLeXLDW/todo-moe/releases/tag/moe-v0.3.1-vc50) |
| [0.3.0](0.3.0.md) | 新增更强的完成礼花和多种触感，清单庆祝可覆盖整个窗口。 | [vc45](https://github.com/XiaoLeXLDW/todo-moe/releases/tag/moe-v0.3.0-vc45) |
| [0.2.0](0.2.0.md) | 重新整理设置页，将同步、备份、外观和触感放在更容易找到的位置。 | [vc37](https://github.com/XiaoLeXLDW/todo-moe/releases/tag/moe-v0.2.0-vc37) |
| [0.1.0](0.1.0.md) | 提供「今天」「清单」「收件箱」三个入口，加入液态玻璃底栏和主题切换。 | [vc33](https://github.com/XiaoLeXLDW/todo-moe/releases/tag/moe-v0.1.0-vc33) |

## 添加新版本

在本目录写一份 `<版本>.md`，再在 [release-notes](../../release-notes) 添加同名 JSON。填写 `schemaVersion`、`version`、`changes` 和指向摘要的 `versionRecord`，可参考 [1.0.0.json](../../release-notes/1.0.0.json)。

`knownIssues`、`supportedDevices`、`validation` 均可省略。构建时从提交中读取两份文件，签名时自动补入 APK 文件名、哈希、证书指纹和源码链接。
