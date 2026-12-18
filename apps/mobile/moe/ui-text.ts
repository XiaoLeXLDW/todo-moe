import { translateWithFallback } from '@mindwtr/core';

// Mobile-only copy, resolved before inserting any file names or user content.
type Labels = readonly [english: string, simplified: string, traditional: string];
const mobile = {
  'mobile.history.swipeRestore': ['Swipe left to restore', '左滑可恢复', '向左滑動可還原'],
  'mobile.history.openTask': ['Open archived task details', '查看已归档任务详情', '查看已封存任務詳情'],
  'mobile.history.openProject': ['Open archived project', '查看已归档清单', '查看已封存清單'],
  'areas.newHint': ['Group related projects and tasks in an area.', '用文件夹整理相关的清单和任务。', '用文件夾整理相關的清單和任務。'],
  'people.edit': ['Edit person', '编辑联系人', '編輯聯絡人'],
  'people.empty': ['No people yet', '还没有联系人', '還沒有聯絡人'],
  'people.namePlaceholder': ['Person name', '联系人姓名', '聯絡人姓名'],
  'people.newHint': ['Add someone you delegate to or wait on.', '添加任务委派对象或需要等候回复的人。', '新增任務委派對象或需要等候回覆的人。'],
  'people.notePlaceholder': ['Note', '备注', '備註'],
  'people.openReference': ['Open reference link', '打开参考链接', '開啟參考連結'],
  'people.openReferenceFailed': ['Could not open this link.', '无法打开参考链接。', '無法開啟參考連結。'],
  'people.referencePlaceholder': ['Reference link, including obsidian://', '参考链接，支持 obsidian://', '參考連結，支援 obsidian://'],
  'filters.active': ['Active filters', '当前筛选条件', '目前的篩選條件'],
  'savedFilters.defaultName': ['Focus filter', '今天的筛选', '今天的篩選'],
  'savedFilters.deleteTitle': ['Delete saved filter?', '删除已保存的筛选？', '刪除已儲存的篩選？'],
  'savedFilters.label': ['saved filter', '已保存的筛选', '已儲存的篩選'],
  'savedFilters.namePlaceholder': ['Filter name', '筛选名称', '篩選名稱'],
  'savedFilters.save': ['Save', '保存', '儲存'],
  'savedFilters.saveTitle': ['Save filter', '保存筛选', '儲存篩選'],
  'mobile.section.deleteFailed': ['Could not delete section. Please try again.', '无法删除分组，请重试。', '無法刪除分組，請重試。'],
  'mobile.search.queryOnly': ['Only the search text will be saved. Filters are temporary.', '仅保存搜索词，当前筛选条件不会保存。', '僅儲存搜尋詞，目前的篩選條件不會儲存。'],
  'mobile.empty.area': ['The area filter is hiding other items.', '当前文件夹筛选隐藏了其他内容', '目前的文件夾篩選隱藏了其他內容'],
  'mobile.empty.filters': ['Your filters are hiding other items.', '当前筛选隐藏了其他内容', '目前的篩選隱藏了其他內容'],
  'mobile.empty.both': ['The area and other filters are hiding items.', '当前文件夹和筛选条件隐藏了其他内容', '目前的文件夾和篩選條件隱藏了其他內容'],
  'mobile.empty.showAll': ['Show all areas', '查看全部文件夹', '查看全部文件夾'],
  'mobile.empty.clear': ['Clear filters', '清除筛选', '清除篩選'],
  'mobile.backup.title': ['Backup & restore', '备份与恢复', '備份與還原'],
  'mobile.backup.before': [
    'Snapshots save the data before an operation such as an import, restore or bulk capture. A pre-import snapshot may be empty.',
    '快照保存的是导入、恢复或批量添加等操作前的数据。导入前的快照可能为空。',
    '快照儲存的是匯入、還原或批次新增等操作前的資料。匯入前的快照可能為空。',
  ],
  'mobile.backup.replaces': [
    'Restoring replaces local data and rolls back later changes.',
    '恢复会替换本机数据，之后的更改也会丢失。',
    '還原會取代本機資料，之後的變更也會遺失。',
  ],
  'mobile.backup.loadFailed': ['Could not load snapshots. Close and reopen to retry.', '快照加载失败，请收起后重新展开。', '快照載入失敗，請收合後重新展開。'],
  'mobile.import.counts': [
    'Tasks added {{added}}, skipped {{skipped}}.', '新增 {{added}} 个任务，跳过 {{skipped}} 个。', '新增 {{added}} 個任務，略過 {{skipped}} 個。',
  ],
  'mobile.import.existing': [
    'Tasks with the same ID already exist locally. Import keeps their status. Check Done and Trash.',
    '本机已有相同 ID 的任务，重新导入会保留原状态。可到「已完成」或「回收站」查找。',
    '本機已有相同 ID 的任務，重新匯入會保留原狀態。可到「已完成」或「資源回收筒」查找。',
  ],
  'mobile.import.existingLists': [
    'Todoist projects with the same ID already exist locally. Their tasks were skipped.',
    '本机已有相同 ID 的 Todoist 清单，已跳过这些清单中的任务。',
    '本機已有相同 ID 的 Todoist 清單，已略過這些清單中的任務。',
  ],
  'mobile.backup.noUndo': [
    'This will not save another snapshot. Export a backup first to keep your current data.',
    '这次恢复不会另存当前数据。如需保留，请先导出备份。',
    '這次還原不會另存目前資料。如需保留，請先匯出備份。',
  ],
  'mobile.import.deleted': [
    '{{count}} skipped tasks were deleted locally. Re-importing will not restore them, even after permanent deletion.',
    '其中 {{count}} 个任务已在本机删除。仍在回收站的任务可从那里恢复，永久删除的任务不会重新导入。',
    '其中 {{count}} 個任務已在本機刪除。仍在資源回收筒的任務可從那裡還原，永久刪除的任務不會重新匯入。',
  ],
  'mobile.import.restore': [
    'Restore from backup replaces all local data with the JSON backup.',
    '「从备份恢复」会用 JSON 备份完整替换本机数据。',
    '「從備份還原」會用 JSON 備份完整取代本機資料。',
  ],
  'mobile.import.moved': [
    'Previously imported tasks moved to match the CSV: {{count}}.', '已按 CSV 调整 {{count}} 个已有任务的归属。', '已依 CSV 調整 {{count}} 個已有任務的歸屬。',
  ],
  'mobile.import.todoistPlacement': [
    'New tasks appear in their projects under Next Actions.', '新任务会加入对应清单，状态为「下一步」。', '新任務會加入對應清單，狀態為「下一步」。',
  ],
  'mobile.import.tickTickPlacement': [
    'Check the imported lists as well as Inbox. Completed tasks stay completed.', '可在对应清单或收件箱查看任务。已完成的任务会保留完成状态。', '可在對應清單或收件匣查看任務。已完成的任務會保留完成狀態。',
  ],
} satisfies Record<string, Labels>;

// Keep fork-only keys checked against their own English catalog, including
// components rendered with a translator that only knows the shared strings.
export function mobileLabel(t: (key: string) => string, key: keyof typeof mobile) {
  return translateWithFallback(t, key, mobile[key][0]);
}

// Android has no Apple import or iCloud backend. Advertise only shipped options.
const android: Record<string, Labels> = {
  'settings.menuDesc.sync': ['WebDAV, self-hosted cloud, files', 'WebDAV、自托管云端、文件同步', 'WebDAV、自架雲端、檔案同步'],
  'settings.deviceCalendarsDesc': ['Read calendars synced to this device.', '读取已同步到本机的日历事件。', '讀取已同步到本機的日曆事件。'],
  'settings.syncSetupGuideDesc': ['Set up WebDAV, file sync or recovery.', '了解 WebDAV、文件同步和数据恢复。', '瞭解 WebDAV、檔案同步和資料還原。'],
  'settings.importSetupGuideDesc': ['Import from a backup, Mindwtr CSV or another app.', '了解如何从备份、Mindwtr CSV 或其他应用导入。', '瞭解如何從備份、Mindwtr CSV 或其他應用程式匯入。'],
  'settings.syncMobile.scheduledBackgroundSyncIsAvailableForWebdavSelfHostedCloud': [
    'WebDAV and self-hosted cloud support background sync. File sync runs in the foreground or manually.',
    'WebDAV 和自托管云端支持定时后台同步。文件同步可在前台运行或手动触发。',
    'WebDAV 和自架雲端支援定時背景同步。檔案同步可在前景執行或手動觸發。',
  ],
  'onboarding.syncDesc': ['Connect WebDAV, a self-hosted server or a local folder.', '连接 WebDAV、自托管服务器或本地同步文件夹。', '連接 WebDAV、自架伺服器或本機同步文件夾。'],
  'onboarding.importDescMobile': [
    'Restore a backup or import from Todoist, TickTick, DGT GTD, OmniFocus or Mindwtr CSV.',
    '从备份恢复，或导入 Todoist、TickTick、DGT GTD、OmniFocus 或 Mindwtr CSV 文件。',
    '從備份還原，或匯入 Todoist、TickTick、DGT GTD、OmniFocus 或 Mindwtr CSV 檔案。',
  ],
};

export function mobileUiTranslation(key: string, language: string, onAndroid = false): string | undefined {
  const index = language === 'zh-Hant' ? 2 : language === 'zh' || language === 'zh-Hans' ? 1 : 0;
  if (Object.prototype.hasOwnProperty.call(mobile, key)) return mobile[key as keyof typeof mobile][index];
  if (onAndroid && (index !== 0 || language === 'en') && Object.prototype.hasOwnProperty.call(android, key)) return android[key][index];
  return undefined;
}
