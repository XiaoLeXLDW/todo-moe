/** Reviewed mobile UI translation keys only. These names still identify the
 * upstream entities; only the Chinese display vocabulary changes. Never apply
 * this adapter to task titles, persisted data, providers or interpolated text. */
const PROJECT_KEYS = new Set([
  'sandbox.description',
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
  // Here "selected item" is generic, so only Area is changed, not 项目/項目.
  'search.switchedToAllAreas', 'keybindings.clearAreaFilter', 'keybindings.switchArea',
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
  'nav.inbox', 'tab.inbox', 'list.inbox', 'status.inbox', 'keybindings.goInbox',
  'inbox.title', 'inbox.processButton', 'inbox.addPlaceholder', 'inbox.empty', 'inbox.emptyAddHint',
  'inbox.emptyAddHintVoice', 'agenda.emptyStart', 'archived.restoreToInbox', 'trash.restoreToInbox', 'taskEdit.duplicateDoneBody',
  'keybindings.list.setStatus', 'mobileHelp.swipeLeft', 'next.noTasks', 'dailyReview.inboxStep', 'dailyReview.openInbox',
  'review.inboxStep', 'review.inboxStepDesc', 'review.inboxZero', 'review.inboxZeroDesc', 'review.inboxEmpty', 'review.inboxGuide',
  'process.btn', 'process.quickApplyHint', 'process.quickMoveHint', 'settings.inboxProcessing', 'settings.inboxProcessingDesc',
  'settings.feedbackWhereInbox', 'settings.backupMobile.importedTasksStayInInboxSoYouCanProcessThem',
  'settings.appleRemindersImport.deleteAfterImportDescription', 'settings.appleRemindersImport.importedCount',
  'settings.appleRemindersImport.importIncompleteDeleteDescription', 'settings.appleRemindersImport.importIncompleteDescription',
  'settings.syncMobile.importOmnifocusCsvJsonOrZipExportsIntoMindwtrProjects', 'mindSweep.intro', 'mindSweep.summaryCount',
  'mindSweep.summaryHint', 'onboarding.captureAction', 'onboarding.startFreshDesc',
]);

export function adaptMobileEntityTerminology(key: string, template: string, language: string): string {
  // Core uses zh at runtime and zh-Hans as its locale source filename.
  if (language !== 'zh' && language !== 'zh-Hans' && language !== 'zh-Hant') return template;
  const traditional = language === 'zh-Hant';
  const checklist = CHECKLIST_LABELS.get(key);
  if (checklist) return checklist[traditional ? 1 : 0];
  if (CHECKLIST_IMPORT_KEYS.has(key)) {
    return template.replace(/清单子?项|清單子?項/g, traditional ? '檢查項' : '检查项');
  }
  if (key === 'process.modeQuick') return language === 'zh-Hant' ? '快速直達' : '快速直达';
  if (key === 'process.modeGuided') return language === 'zh-Hant' ? '分步引導' : '分步引导';
  if (key === 'inbox.processButton') return language === 'zh-Hant' ? '整理收件匣' : '整理收件箱';
  // Here the second 项目 translates inbox "items", not another Project.
  if (['settings.gettingStartedContentDesc', 'settings.gettingStartedContentConfirmDesc', 'settings.gettingStartedContentContinueDesc'].includes(key) && language !== 'zh-Hant') {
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
