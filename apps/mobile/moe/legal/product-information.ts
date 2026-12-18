export const productHelp = `快速开始

点底部「＋」，输入标题后保存。日期和清单可以稍后再选。「今天」集中显示需要关注的任务。用文件夹收纳清单，再用分组把清单分成几个阶段。

整理收件箱

在收件箱里左滑任务，点「下一步」把它移出收件箱，点「更多」可更改状态或指定清单。要一次整理多条，长按一条任务，再选中其他任务，用底部操作栏批量处理。

勾选与撤销

点任务前的圆圈标记完成。如果任务有检查项，点标题就能展开并逐项勾选。勾完最后一项，整个任务也会完成。

点完成提示里的「撤销」可以恢复任务。如果刚勾完最后一项，撤销会同时取消最后一项的勾选，之前勾好的部分保持不变。误删的任务可以去「回收站」找回。

外观与触感

在「设置 → 外观」调整配色和玻璃效果。在「设置 → 动画与触感」试用不同的触感。想在完成清单时看到礼花，开启「清单完成庆祝」，把动画强度调到「增强」或「夸张」。

备份与恢复

换手机前，打开「设置 → 备份与恢复 → 备份」，点「导出备份」，把文件复制到新手机。恢复会覆盖本机数据，操作前请先备份要保留的内容。

• 「从备份恢复」会载入你选择的 JSON 备份。
• 「恢复快照」可以回到导入等操作之前。导入前没有任务，快照也会是空的。
• 再次导入同一份 CSV 时，已识别的重复任务会保留原状态。找不到时可以看看「已完成」和「回收站」。

更新与反馈

在「帮助与关于 → 下载与更新」打开 GitHub，下载文件名带 stable 的 APK，直接覆盖安装正式版，无需先卸载。

遇到问题可以点「反馈问题」，说明应用版本、手机型号、操作步骤和遇到的现象。分享截图或日志前，请遮住个人信息。`;

export const productPrivacy = `本机数据

Todo Moe 无需注册。任务、笔记和设置保存在手机上。正式版和测试版各自保存本地数据。如果两者连到同一个同步目录，就会共享其中的数据。

卸载应用或清除数据前，请先导出备份。备份可能包含任务、笔记和设置，保存在共享文件夹或云盘时，请检查谁有权查看。

同步与联网

• 开启同步后，应用会和你选定的 WebDAV 服务器、自托管服务或文件夹交换数据。
• 使用在线 AI 或语音转写时，所选服务会收到处理所需的任务内容或录音。
• 订阅在线日历或打开远程附件时，应用会访问对应的服务。
• 下载更新、查看源码和反馈问题会打开 GitHub。公开提交的问题和附件，其他人也能看到。

权限与系统搜索

通知用于任务提醒，麦克风用于录音，日历权限用于读取或写入日程。导入、导出和添加附件时，由你选择文件或文件夹。

开启「在系统搜索中显示」后，Android 可以在本机按标题查找任务、清单和文件夹。

统计与日志

Todo Moe 不向 Mindwtr 发送使用统计或问题反馈。只有测试版提供详细日志，日志保存在本机。分享日志或截图前，请移除私人任务、账号、服务地址和访问令牌。`;

const productHelpEn = `Quick start

Tap + at the bottom, enter a title, and save. You can add a date or choose a list later. Today brings together tasks that need your attention. Group related projects in an area and divide each project into sections.

Organize your Inbox

Swipe left on a task and tap Next to move it out of your Inbox. Tap More to change its status or assign a project. To organize several tasks at once, long-press one, select the others, and use the bottom bar.

Complete and undo

Tap the circle beside a task to finish it. If it has a checklist, tap the title to expand it. Checking the last item completes the task.

Tap Undo in the confirmation message to reopen the task. If you just checked the last item, Undo clears that checkmark and keeps the others. You can recover deleted tasks from Trash.

Appearance and haptics

Choose colors and glass effects in Settings → Appearance. Try different haptics in Settings → Motion & haptics. For confetti, turn on Celebrate completed lists and set Motion to Enhanced or Maximal.

Backup and restore

Before switching phones, go to Settings → Backup & restore → Backup, tap Export Backup, and copy the file to the new phone. Restoring replaces local data, so back up anything you want to keep first.

• Restore Backup loads the JSON file you choose.
• Recovery snapshots let you go back to a point before an import or another change. If you had no tasks before importing, that snapshot will be empty.
• Importing the same CSV again keeps the status of recognized duplicates. Check Done and Trash for missing tasks.

Updates and feedback

Open Help & about → Download & updates and get the APK with “stable” in its name from GitHub. Install it over your current Stable version without uninstalling first.

Use Report a problem to share your app version, phone model, steps, and what happened. Remove personal details from screenshots and logs before sharing.`;

const productPrivacyEn = `Local data

Todo Moe stores your tasks, notes, and settings on your phone. You can use it without an account. Stable and Dev each have their own local data. If both use the same sync folder, they share its contents.

Export a backup before uninstalling the app or clearing its data. Backups can include tasks, notes, and settings. If you save one to a shared folder or cloud drive, check who can access it.

Sync and online features

• When you enable sync, Todo Moe exchanges data with the WebDAV server, self-hosted service, or folder you choose.
• Online AI and transcription services receive the task content or recordings they need to process your request.
• Calendar subscriptions and remote attachments connect to their respective services.
• Downloads, source code, and feedback links open GitHub. Anyone can see public issues and their attachments.

Permissions and system search

Todo Moe uses notifications for reminders, the microphone for recordings, and calendar access to read or write events. You choose the files and folders for imports, exports, and attachments.

If you enable system search, Android can find tasks, projects, and areas by title on your device.

Analytics and logs

Todo Moe does not send usage analytics or feedback to Mindwtr. Only the Dev build offers detailed logging. Logs stay on your phone. Before sharing logs or screenshots, remove private tasks, account details, server addresses, and access tokens.`;

export const getProductHelp = (language: string) => language.startsWith('zh') ? productHelp : productHelpEn;
export const getProductPrivacy = (language: string) => language.startsWith('zh') ? productPrivacy : productPrivacyEn;
