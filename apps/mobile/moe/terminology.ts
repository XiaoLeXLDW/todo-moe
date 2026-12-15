/** Reviewed mobile UI translation keys only. These names still identify the
 * upstream entities; only the Chinese display vocabulary changes. Never apply
 * this adapter to task titles, persisted data, providers or interpolated text. */
const PROJECT_KEYS = new Set([
  'sandbox.description', 'sandbox.confirmDescription', 'quickAdd.placeholder',
  'nav.projects', 'list.groupByProject', 'bulk.keepProject',
  'task.createProjectFromTask', 'task.promoteToProjectFailed', 'task.promoteToProjectCreated', 'task.promoteToProjectMoved',
  'taskEdit.projectLabel', 'taskEdit.noProjectOption', 'task.aria.openProject',
  'projects.areaInUse', 'projects.projectOrder', 'projects.archiveFailed', 'projects.reactivateFailed', 'projects.createFailed',
  'projects.collapseSidebar', 'projects.resizeSidebar', 'projects.cancel', 'projects.cancelConfirmTitle',
  'projects.cancelConfirmBody', 'projects.cancelFailed', 'projects.title', 'projects.activeSection',
  'projects.noProjects', 'projects.noProjectsInArea', 'projects.selectProject', 'projects.addTaskPlaceholder',
  'projects.noActiveTasks', 'projects.projectName', 'projects.deleteConfirm', 'projects.deleted',
  'projects.deleteFailed', 'projects.restoreFailed', 'projects.count', 'projects.addPlaceholder',
  'projects.emptyHint', 'projects.emptyHintFiltered', 'projects.empty', 'projects.notesPlaceholder', 'projects.search',
  'projects.archivedTaskInspectionHint', 'projects.archivedReadOnlyHint', 'projects.archiveHelp',
  'projects.completeConfirm', 'projects.archiveConfirm', 'projects.projectTypeHelpLabel', 'projects.projectTypeHelpText',
  'projects.sequentialScopeHelpText', 'projects.reviewAtHint', 'projects.nextActionPromptComplete',
  'projects.maxFocusedProjects', 'projects.moveProjectFailed', 'projects.duplicated', 'projects.duplicateFailed',
  'areas.deleteConfirm', 'inbox.projectHint', 'inbox.assignProjectQuestion', 'inbox.noProject', 'next.warningHint',
  'filters.projects', 'project.notes', 'timeline.emptyHint',
  'review.projectsStep', 'review.projectsStepDesc', 'review.projectsHint', 'review.somedayStepDesc',
  'review.summaryProjectsOk', 'review.summaryProjectsMissing', 'review.weekProjectsMovedCount',
  'review.stuckQuestion', 'review.projectsLabel', 'review.expandEverything',
  'process.moreThanOneStepDesc', 'process.moreThanOneStepYes', 'process.project', 'process.projectDesc',
  'process.noProject', 'process.makeProject', 'process.useExistingProject', 'process.createProject',
  'settings.inboxProjectFirst', 'settings.defaultProjectFlowMode', 'settings.defaultProjectFlowModeDesc',
  'settings.featureTimelineDesc', 'settings.weeklyReviewIncludeContextsStepDesc', 'settings.unassignedAreaColorDesc',
  'settings.feedbackWhereProjects', 'settings.appSearchDesc', 'settings.aiUsageBreakdown',
  'agenda.reviewDueProjects', 'focus.group.project', 'someday.inProjects', 'viewSections.manageHint',
  'search.placeholder', 'search.scopeHint', 'search.resultProject', 'search.inProjectSuffix',
  'search.scope.projects', 'search.scope.projectTasks', 'archived.searchProjectsPlaceholder',
  'archived.emptyProjects', 'archived.emptyProjectsHint', 'archived.restoreProject',
  'trash.emptyHintWithProjects', 'trash.clearAllConfirmBodyWithProjects', 'trash.restoreProject', 'trash.projectType',
  'keybindings.goProjects', 'markdown.referenceDeletedProject',
  'onboarding.subtitle', 'onboarding.startFreshDesc', 'onboarding.toastReady',
  'settings.backupMobile.backupPreviewCounts', 'settings.backupMobile.importedTaskProjectCounts',
  'settings.backupMobile.importTodoistTasksFromProjects', 'settings.backupDiagnostics.noActiveRecords',
  'settings.importDiagnostics.missingParent',
  'settings.backupMobile.importedTodoistTasksIntoProjects', 'settings.backupMobile.importedTaskProjectAreaCounts',
  'settings.backupMobile.importedTaskProjectSectionAreaCounts', 'settings.backupMobile.moreProjects',
  'settings.backupMobile.ticktickProjectsWillBeCreated', 'settings.backupMobile.projectsWillBeCreated',
  'settings.backupMobile.projectsWillBeCreatedWhenNeeded', 'settings.backupMobile.tasksStayedOutsideProjects',
  'settings.backupMobile.tasksWillStayOutsideProjects', 'settings.syncMobile.importDgtGtdJsonOrZipExportsIntoMindwtrAreas',
  'settings.syncMobile.importOmnifocusCsvJsonOrZipExportsIntoMindwtrProjects', 'settings.syncMobile.importTodoistCsvOrZipExportsIntoMindwtrProjects',
  'settings.syncMobile.importMindwtrCsvFileIntoMindwtrAreasProjectsAndTasks', 'settings.syncMobile.importTicktickCsvOrZipBackupsIntoMindwtrAreas',
]);

const AREA_KEYS = new Set([
  'projects.areaInUse', 'projects.manageAreas', 'projects.editArea', 'projects.renameArea', 'projects.createAreaFailed',
  'projects.noProjectsInArea', 'projects.emptyHintFiltered', 'projects.areaLabel', 'projects.areaFilter',
  'projects.allAreas', 'projects.noArea', 'projects.deletedAreaFilterResetAlert', 'projects.sortAreas', 'projects.areaReorderFailed',
  'areas.deleteConfirm', 'areas.search', 'areas.manage', 'areas.new', 'areas.namePlaceholder', 'areas.edit',
  'bulk.keepArea', 'list.groupByArea', 'taskEdit.areaLabel', 'taskEdit.noAreaOption', 'task.aria.area',
  'review.noArea', 'review.withoutArea', 'review.expandAreas', 'settings.menuDesc.manage',
  'settings.defaultArea', 'settings.defaultAreaDesc', 'settings.defaultAreaNone', 'settings.defaultAreaActive',
  'settings.unassignedAreaColorDesc', 'settings.appSearchDesc', 'focus.group.area', 'search.areaFilterFailed',
  'keybindings.clearAreaFilter', 'keybindings.switchArea',
  'settings.backupMobile.importedTaskProjectAreaCounts', 'settings.backupMobile.importedTaskProjectSectionAreaCounts',
  'settings.backupMobile.omnifocusAreasCreated', 'settings.backupMobile.omnifocusAreasWillBeCreated',
  'settings.backupMobile.dgtAreasWillBeCreated', 'settings.backupMobile.mindwtrCsvAreasWillBeCreated',
  'settings.backupMobile.ticktickAreasWillBeCreated', 'settings.syncMobile.importDgtGtdJsonOrZipExportsIntoMindwtrAreas',
  'settings.syncMobile.importMindwtrCsvFileIntoMindwtrAreasProjectsAndTasks', 'settings.syncMobile.importTicktickCsvOrZipBackupsIntoMindwtrAreas',
]);

const SECTION_KEYS = new Set([
  'projects.moveSectionUp', 'projects.moveSectionDown', 'projects.moveSectionLeft', 'projects.moveSectionRight',
  'projects.sectionReorderFailed', 'projects.sectionSaveFailed', 'projects.sectionNotes', 'projects.sectionNotesPlaceholder',
  'projects.sectionsLabel', 'projects.addSection', 'projects.sectionPlaceholder', 'projects.noSection',
  'projects.deleteSectionConfirm', 'projects.reorderSections', 'projects.sequentialScopeHelpText',
  'projects.sequentialAcrossSections', 'projects.sequentialWithinSections',
  'bulk.keepSection', 'task.convertToSection', 'task.convertToSectionCreated', 'task.convertToSectionFailed',
  'taskEdit.sectionLabel', 'taskEdit.noSectionOption', 'sections.search', 'agenda.expandOtherSections',
  'viewSections.somedaySections', 'viewSections.somedaySection', 'viewSections.noSection', 'viewSections.add',
  'viewSections.rename', 'viewSections.manageHint', 'viewSections.nameHint', 'viewSections.updateFailed',
]);

// A checklist belongs to one task. "List" is already used for Project on mobile.
const CHECKLIST_LABELS = new Map<string, [string, string]>([
  ['checklist.progress', ['检查项进度', '檢查項進度']],
  ['taskEdit.checklist', ['检查项', '檢查項']],
  ['taskEdit.tab.list', ['检查项', '檢查項']],
  ['taskEdit.shoppingListPrompt', ['用检查项记录购物内容？', '用檢查項記錄購物內容？']],
  ['taskEdit.openChecklistMode', ['打开检查项模式', '開啟檢查項模式']],
  ['taskEdit.addItem', ['添加检查项', '新增檢查項']],
  ['taskEdit.itemNamePlaceholder', ['检查项名称', '檢查項名稱']],
  ['taskEdit.noChecklistItems', ['还没有检查项', '還沒有檢查項']],
  ['taskEdit.resetChecklist', ['重置检查项', '重設檢查項']],
  ['task.aria.expandChecklistHint', ['双击展开检查项。', '點兩下展開檢查項。']],
  ['task.aria.collapseChecklistHint', ['双击收起检查项。', '點兩下收合檢查項。']],
]);
const CHECKLIST_IMPORT_KEYS = new Set([
  'settings.backupMobile.importedTasksKeepOmnifocusNotesDatesTagsRecurrenceAndChecklist',
  'settings.backupMobile.checklistItemsPreserved', 'settings.backupMobile.checklistItemsWillBePreserved',
  'settings.backupMobile.nestedTasksBecameChecklistItems', 'settings.backupMobile.nestedTasksWillBecomeChecklistItems',
  'settings.backupMobile.subtasksBecameChecklistItems', 'settings.backupMobile.subtasksWillBecomeChecklistItems',
]);

const INBOX_KEYS = new Set([
  'nav.inbox', 'tab.inbox', 'list.inbox', 'status.inbox', 'keybindings.goInbox', 'starter.processInbox.check1',
  'inbox.title', 'inbox.processButton', 'inbox.addPlaceholder', 'inbox.empty', 'inbox.emptyAddHint',
  'inbox.emptyAddHintVoice', 'agenda.emptyStart', 'archived.restoreToInbox', 'trash.restoreToInbox', 'taskEdit.duplicateDoneBody',
  'keybindings.list.setStatus', 'mobileHelp.swipeLeft', 'next.noTasks', 'dailyReview.inboxStep', 'dailyReview.openInbox',
  'review.inboxStep', 'review.inboxZero', 'review.inboxEmpty', 'review.inboxGuide',
  'process.btn', 'process.quickApplyHint', 'process.quickMoveHint', 'settings.inboxProcessing', 'settings.inboxProcessingDesc',
  'settings.feedbackWhereInbox', 'settings.backupMobile.importedTasksStayInInboxSoYouCanProcessThem',
  'settings.appleRemindersImport.deleteAfterImportDescription', 'settings.appleRemindersImport.importedCount',
  'settings.appleRemindersImport.importIncompleteDeleteDescription', 'settings.appleRemindersImport.importIncompleteDescription',
  'settings.syncMobile.importOmnifocusCsvJsonOrZipExportsIntoMindwtrProjects', 'mindSweep.intro', 'mindSweep.summaryCount',
  'mindSweep.summaryHint', 'onboarding.captureAction', 'onboarding.startFreshDesc',
]);

const TRASH_KEYS = new Set([
  'nav.trash', 'keybindings.goTrash', 'task.deleteConfirmBody', 'inbox.movedToTrash', 'projects.deleted',
  'trash.title', 'trash.empty', 'trash.clearAll', 'trash.clearAllConfirmBodyWithProjects',
]);

// "Items" here are tasks or records, never projects.
const CHINESE_LABELS = new Map<string, [string, string]>([
  ['people.title', ['联系人', '聯絡人']],
  ['review.inboxStepDesc', ['逐个整理收件箱中的任务。', '逐一整理收件匣中的任務。']],
  ['review.inboxZeroDesc', ['个任务待整理。可移到下一步行动、清单或回收站。', '個任務待整理。可移到下一步行動、清單或資源回收筒。']],
  ['review.waitingHint', ['逐个检查等待中的任务。收到回复了吗？需要提醒对方吗？', '逐一檢查等待中的任務。收到回覆了嗎？需要提醒對方嗎？']],
  ['review.aiStepDesc', ['找出久未推进的任务并提供整理建议。', '找出久未推進的任務並提供整理建議。']],
  ['review.aiEmpty', ['没有发现久未推进的任务。', '沒有發現久未推進的任務。']],
  ['review.summaryInboxCount', ['收件箱中还有 {{count}} 个任务', '收件匣中還有 {{count}} 個任務']],
  ['review.summaryWaitingStale', ['{{count}} 个等待中的任务超过两周未更新', '{{count}} 個等待中的任務超過兩週未更新']],
  ['review.moreItems', ['条其他记录', '筆其他記錄']],
  ['someday.empty', ['暂无将来要做的任务', '暫無將來要做的任務']],
  ['someday.emptyHint', ['把还没决定何时开始的任务放到「将来/也许」。', '把還沒決定何時開始的任務放到「將來/也許」。']],
  ['search.switchedToAllAreas', ['已切换到「所有文件夹」以显示所选内容。', '已切換到「所有文件夾」以顯示所選內容。']],
  ['settings.importDiagnostics.skippedArchiveEntries', ['已跳过压缩包中 {{count}} 个不支持的文件。', '已略過壓縮檔中 {{count}} 個不支援的檔案。']],
  ['settings.syncMobile.restoreBackup', ['从备份恢复', '從備份還原']],
  ['settings.syncMobile.replaceLocalDataFromABackupJsonFile', ['用 JSON 备份完整替换本机数据。', '用 JSON 備份完整取代本機資料。']],
  ['settings.mergeBackupDesc', ['合并 JSON 备份与本机数据，保留较新的记录。', '合併 JSON 備份與本機資料，保留較新的記錄。']],
  ['settings.exportCsvDesc', ['导出为 Mindwtr CSV。重新导入时会跳过已有的任务 ID。', '匯出為 Mindwtr CSV。重新匯入時會略過已有的任務 ID。']],
  ['settings.backupMobile.thisFileIsNotAValidMindwtrBackup', ['请选择有效的 JSON 备份文件。', '請選擇有效的 JSON 備份檔。']],
  ['settings.backupDiagnostics.newerVersion', ['此备份由较新版本（{{version}}）创建。', '此備份由較新版本（{{version}}）建立。']],
  ['settings.backupDiagnostics.olderVersion', ['此备份由较旧版本（{{version}}）创建。', '此備份由較舊版本（{{version}}）建立。']],
  ['settings.backupMobile.backupRestoredWithSnapshot', ['备份已恢复。恢复前的快照时间为 {{snapshotName}}。', '備份已還原。還原前的快照時間為 {{snapshotName}}。']],
  ['settings.backupMobile.recoverySnapshotSaved', ['已保存操作前的快照（{{snapshotName}}）。', '已儲存操作前的快照（{{snapshotName}}）。']],
  ['settings.backupMobile.recoverySnapshotRestored', ['已恢复到快照保存时的状态。', '已還原到快照儲存時的狀態。']],
  ['settings.syncMobile.importOmnifocusCsvJsonOrZipExportsIntoMindwtrProjects', ['从 OmniFocus 的 CSV、JSON 或 ZIP 文件导入清单和任务。', '從 OmniFocus 的 CSV、JSON 或 ZIP 檔案匯入清單和任務。']],
]);

export function adaptMobileEntityTerminology(key: string, template: string, language: string): string {
  // Core uses zh at runtime and zh-Hans as its locale source filename.
  if (language !== 'zh' && language !== 'zh-Hans' && language !== 'zh-Hant') return template;
  const traditional = language === 'zh-Hant';
  const label = CHINESE_LABELS.get(key);
  if (label) return label[traditional ? 1 : 0];
  if (TRASH_KEYS.has(key)) template = template.replaceAll('垃圾桶', traditional ? '資源回收筒' : '回收站');
  const checklist = CHECKLIST_LABELS.get(key);
  if (checklist) return checklist[traditional ? 1 : 0];
  if (CHECKLIST_IMPORT_KEYS.has(key)) {
    return template.replace(/清单子?项|清單子?項/g, traditional ? '檢查項' : '检查项');
  }
  if (key === 'process.modeQuick') return language === 'zh-Hant' ? '快速直達' : '快速直达';
  if (key === 'process.modeGuided') return language === 'zh-Hant' ? '分步引導' : '分步引导';
  if (key === 'inbox.processButton') return language === 'zh-Hant' ? '整理收件匣' : '整理收件箱';
  // Here the second 项目 translates inbox "items", not another Project.
  if (['settings.gettingStartedContentDesc', 'settings.gettingStartedContentConfirmDesc', 'settings.gettingStartedContentContinueDesc'].includes(key)) {
    if (traditional) return template.replaceAll('「快速上手」專案', '「快速上手」清單').replace('範例收集箱項目', '範例收件匣任務');
    return template.replaceAll('“快速上手”项目', '“快速上手”清单').replace('示例收集箱项目', '示例收件箱任务');
  }
  const project = PROJECT_KEYS.has(key);
  const area = AREA_KEYS.has(key);
  const section = SECTION_KEYS.has(key);
  const inbox = INBOX_KEYS.has(key);
  if (!project && !area && !section && !inbox) return template;
  // Keep interpolation placeholders intact, including a future localized name.
  // Components substitute actual user values only after LanguageContext.t().
  return template.replace(/\{\{[^}]*\}\}|项目|項目|專案|领域|領域|区域|區域|分区|分區|分节|分節|区段|區段|收集箱|收集匣/g, (token) => {
    if (inbox && /^(收集箱|收集匣)$/.test(token)) return traditional ? '收件匣' : '收件箱';
    if (project && /^(项目|項目|專案)$/.test(token)) return traditional ? '清單' : '清单';
    if (area && /^(领域|領域|区域|區域)$/.test(token)) return traditional ? '文件夾' : '文件夹';
    if (section && /^(分区|分區|分节|分節|区段|區段)$/.test(token)) return traditional ? '分組' : '分组';
    return token;
  });
}
