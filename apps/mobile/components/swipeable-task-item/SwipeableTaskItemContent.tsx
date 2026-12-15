import React, { type ReactNode, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View, type AccessibilityState, type ViewStyle } from 'react-native';
import { CircleDot, History, Hourglass, Pencil, Repeat } from 'lucide-react-native';
import { useStatusColors } from '../../hooks/use-status-colors';
import {
    getInlineMarkdownPreview,
    getTaskAgeLabel,
    getTaskUrgency,
    formatI18nTemplate,
    formatTimeEstimateLabel,
    formatTimeSpentLabel,
    isTaskActionable,
    isTaskCancelled,
    isTaskCompleted,
    resolveTaskTextDirection,
    safeFormatDate,
    tFallback,
    TASK_PRIORITY_COLORS,
} from '@mindwtr/core';
import type { Area, Language, Project, ProjectSequenceTaskCue, Section, Task } from '@mindwtr/core';
import type { ThemeColors } from '../../hooks/use-theme-colors';
import { AppPressable } from '../app-pressable';
import { FocusStarIcon } from '../FocusStarIcon';
import { MarkdownInlineText } from '../markdown-text';
import { styles } from './swipeable-task-item.styles';
import { CompactText } from '@/components/compact-text';
import { MoeCheckButton, MoeSelectionIndicator } from '../../moe/MoeCheckButton';
import { mixColor } from '../../moe/themes';
import { MoeCompletionTitle } from '../../moe/MoeCompletionRow';
import { useReducedMotion } from '../../hooks/use-reduced-motion';
import { cubicRelease, MOE_LIST_REFLOW_MS } from '../../moe/completion-motion';
import Reanimated, { withTiming, type EntryExitAnimationFunction, type LayoutAnimationsValues } from 'react-native-reanimated';
import type { RecurringReset } from '../../moe/completion';
import type { CompletionMeasureRefs } from '../../moe/MoeCompletionFeedback';
import type { FeedbackAppearance } from '../../moe/MoeCompletionFeedbackState';
import { MoeChecklistItem } from '../../moe/MoeChecklistItem';
import { MoeChecklistProgress } from '../../moe/MoeChecklistProgress';

// Yoga and VirtualizedList see the final size immediately. Animate only the
// card's clip, leaving position and undo handoff to the surrounding cell.
function checklistCardLayout(values: LayoutAnimationsValues) {
    'worklet';
    return {
        initialValues: { height: values.currentHeight },
        animations: { height: withTiming(values.targetHeight, { duration: MOE_LIST_REFLOW_MS, easing: cubicRelease }) },
    };
}

function checklistEnter() {
    'worklet';
    const config = { duration: MOE_LIST_REFLOW_MS, easing: cubicRelease };
    return { initialValues: { opacity: 0, transform: [{ translateY: -5 }] },
        animations: { opacity: withTiming(1, config), transform: [{ translateY: withTiming(0, config) }] } };
}
function checklistExit() {
    'worklet';
    const config = { duration: MOE_LIST_REFLOW_MS, easing: cubicRelease };
    return { initialValues: { opacity: 1, transform: [{ translateY: 0 }] },
        animations: { opacity: withTiming(0, config), transform: [{ translateY: withTiming(-4, config) }] } };
}

// Fabric can pull the height update before Reanimated registers a new layout
// worklet in componentDidUpdate. Arm it at the old height, then change the
// contents before paint. Restored rows and rapid reversals need no staging.
function useChecklistTransition(expanded: boolean, enabled: boolean) {
    const [transition, setTransition] = useState({ expanded, active: false });
    const changed = expanded !== transition.expanded;
    const arming = enabled && changed && !transition.active;
    useLayoutEffect(() => {
        if (changed || (!enabled && transition.active)) {
            setTransition({ expanded, active: enabled });
        }
    }, [changed, enabled, expanded, transition.active]);
    useEffect(() => {
        if (!transition.active) return;
        const timer = setTimeout(() => setTransition({ expanded: transition.expanded, active: false }),
            MOE_LIST_REFLOW_MS + 32);
        return () => clearTimeout(timer);
    }, [transition]);
    return { transitioning: enabled && (changed || transition.active), visible: arming ? transition.expanded : expanded };
}

interface SwipeableTaskItemContentProps {
    accessibilityActions: { label: string; name: string }[];
    accessibilityHint: string;
    accessibilityLabel: string;
    accessibilityState?: AccessibilityState;
    canShowFocusToggle: boolean;
    /** When set, the star renders disabled with this as its label. */
    focusToggleDisabledLabel?: string;
    checklistProgress: { completed: number; percent: number; total: number } | null;
    dateLabels: { dueLabel: string | null; dueAt: number | null; startLabel: string | null; startAfterDue: boolean };
    hideChecklistProgress: boolean;
    hideContexts: boolean;
    hideProjectMeta: boolean;
    hideStatusBadge: boolean;
    /** Title-only row: suppress the description preview and metadata parts row. */
    hideDetails: boolean;
    /** Render the status control as a compact icon button (no status-name label) for single-status lists */
    statusBadgeAsIcon: boolean;
    isDark: boolean;
    isHighlighted: boolean;
    isMultiSelected: boolean;
    showFocusHighlight: boolean;
    language: string;
    localChecklist: Task['checklist'];
    checklistWriteDisabled?: boolean;
    interactionDisabled?: boolean;
    onAccessibilityAction: (event: { nativeEvent: { actionName: string } }) => void;
    onContextPress?: (context: string) => void;
    onEditCompletedAt?: () => void;
    onLongPress: () => void;
    onOpenStatusMenu: () => void;
    onPress: () => void;
    onComplete?: () => void;
    onEditChecklist: () => void;
    completionPending?: boolean;
    completionCheckExit?: EntryExitAnimationFunction;
    completionReset?: RecurringReset;
    completionMeasureRefs?: CompletionMeasureRefs;
    completionAppearanceRef?: React.MutableRefObject<FeedbackAppearance | null>;
    onProjectPress?: (projectId: string) => void;
    onTagPress?: (tag: string) => void;
    onToggleChecklist: () => void;
    onToggleChecklistItem: (itemId: string) => void | Promise<void>;
    onToggleFocus: () => void;
    projects: Project[];
    sectionById: Map<string, Section>;
    projectDeadlineLabel?: string;
    footerContent?: ReactNode;
    recurrenceLabel?: string;
    sequenceCue?: ProjectSequenceTaskCue;
    areas: Area[];
    selectable?: boolean;
    selectionMode: boolean;
    showChecklist: boolean;
    showTaskAge: boolean;
    t: (key: string) => string;
    task: Task;
    tc: ThemeColors;
}

const ChecklistStep = React.memo(function ChecklistStep({ id, label, checked, disabled, finalStep, onToggle, tc }: {
    id: string;
    label: string;
    checked: boolean;
    disabled: boolean;
    finalStep: boolean;
    onToggle: SwipeableTaskItemContentProps['onToggleChecklistItem'];
    tc: ThemeColors;
}) {
    return <MoeChecklistItem checked={checked} disabled={disabled} finalStep={finalStep}
        label={label} onPress={() => onToggle(id)} tc={tc} />;
});

export function hasInspectableTaskChecklist(
    task: Pick<Task, 'status'>,
    checklistProgress: Pick<NonNullable<SwipeableTaskItemContentProps['checklistProgress']>, 'total'> | null,
) {
    return task.status !== 'reference' && Boolean(checklistProgress?.total);
}

export function canExecuteTaskChecklist(
    task: Pick<Task, 'status' | 'taskMode'>,
    checklistProgress: Pick<NonNullable<SwipeableTaskItemContentProps['checklistProgress']>, 'total'> | null,
) {
    return hasInspectableTaskChecklist(task, checklistProgress)
        && (task.taskMode === 'list' || isTaskActionable(task));
}

export function SwipeableTaskItemContent({
    accessibilityActions,
    accessibilityHint,
    accessibilityLabel,
    accessibilityState,
    areas,
    canShowFocusToggle,
    focusToggleDisabledLabel,
    checklistProgress,
    dateLabels,
    hideChecklistProgress,
    hideContexts,
    hideProjectMeta,
    hideStatusBadge,
    hideDetails,
    statusBadgeAsIcon,
    isDark,
    isHighlighted,
    isMultiSelected,
    showFocusHighlight,
    interactionDisabled = false,
    language,
    localChecklist,
    checklistWriteDisabled = false,
    onAccessibilityAction,
    onContextPress,
    onEditCompletedAt,
    onLongPress,
    onOpenStatusMenu,
    onPress,
    onComplete,
    onEditChecklist,
    completionPending = false,
    completionCheckExit,
    completionReset,
    completionMeasureRefs,
    completionAppearanceRef,
    onProjectPress,
    onTagPress,
    onToggleChecklist,
    onToggleChecklistItem,
    onToggleFocus,
    projects,
    sectionById,
    projectDeadlineLabel,
    footerContent,
    recurrenceLabel,
    sequenceCue,
    selectable = false,
    selectionMode,
    showChecklist,
    showTaskAge,
    t,
    task,
    tc,
}: SwipeableTaskItemContentProps) {
    const { project, projectColor, section } = useMemo(() => {
        const activeProject = !hideDetails && !hideProjectMeta && task.projectId
            ? projects.find((item) => item.id === task.projectId) : undefined;
        const projectArea = activeProject?.areaId
            ? areas.find((area) => area.id === activeProject.areaId)
            : undefined;
        return {
            project: activeProject,
            projectColor: projectArea?.color,
            section: activeProject && task.sectionId ? sectionById.get(task.sectionId) : undefined,
        };
    }, [areas, hideDetails, hideProjectMeta, projects, sectionById, task.projectId, task.sectionId]);

    const resolvedDirection = useMemo(() => resolveTaskTextDirection(task), [task]);
    const editChecklistLabel = language.startsWith('zh') ? (language === 'zh-Hant' ? '編輯檢查項' : '编辑检查项')
        : `${tFallback(t, 'common.edit', 'Edit')}: ${tFallback(t, 'taskEdit.checklist', 'Checklist')}`;
    const canInspectChecklist = hasInspectableTaskChecklist(task, checklistProgress);
    const textDirection = resolvedDirection === 'rtl' ? 'rtl' : 'ltr';
    const textAlign = resolvedDirection === 'rtl' ? 'right' : 'left';
    const timeEstimateLabel = (() => {
        if (hideDetails || !task.timeEstimate) return null;
        return formatTimeEstimateLabel(task.timeEstimate);
    })();
    const { dueLabel, dueAt, startLabel, startAfterDue } = dateLabels;
    // Core compares hours remaining with 0, 24 and 72. A local-day cache
    // alone would miss a timed deadline passing in the middle of the day.
    const hoursLeft = dueAt === null || hideDetails ? null : Math.floor((dueAt - Date.now()) / 3_600_000);
    const { dueDate, status } = task;
    const urgency = useMemo(() => hoursLeft === null ? undefined : getTaskUrgency({ dueDate, status }),
        [dueDate, hoursLeft, status]);
    const dueColor = urgency === 'overdue' ? tc.danger
        : urgency === 'urgent' || urgency === 'upcoming' ? tc.warning : tc.secondaryText;
    const startDateLabel = tFallback(t, 'taskEdit.startDateLabel', 'Start');
    const dateIssueLabel = startAfterDue
        ? tFallback(t, 'task.dateIssue.startAfterDue', 'Starts after due date')
        : null;
    const terminalTimestamp = (() => {
        if (hideDetails) return null;
        if (isTaskCancelled(task)) {
            if (!task.cancelledAt) return null;
            return {
                key: 'cancelled',
                label: tFallback(t, 'task.cancelled', 'Cancelled'),
                timestamp: safeFormatDate(task.cancelledAt, 'Pp', task.cancelledAt),
                editable: false,
            };
        }
        if (!isTaskCompleted(task)) return null;
        const completionTimestamp = task.completedAt || task.updatedAt;
        if (!completionTimestamp) return null;
        return {
            key: 'completed',
            label: tFallback(t, 'list.done', 'Completed'),
            timestamp: safeFormatDate(completionTimestamp, 'Pp', completionTimestamp),
            editable: true,
        };
    })();
    // Age is detail: the Focus "hide details" toggle drops it with the rest.
    const ageLabel = showTaskAge && !hideDetails && task.status !== 'done' && task.status !== 'reference'
        ? getTaskAgeLabel(task.createdAt, language as Language) : null;
    const statusColors = useStatusColors()[task.status];
    const isAvailableNextAction = sequenceCue === 'available';
    const descriptionPreview = useMemo(
        () => !hideDetails && task.description ? getInlineMarkdownPreview(task.description) : '',
        [hideDetails, task.description],
    );
    const metaParts: ReactNode[] = [];
    const canNavigateMeta = !selectionMode;

    // Items are separated by the row's gap alone. A "·" between them used to be
    // its own node, so a wrapped line could start with a lone dot (#1161).
    const addMetaPart = (node: ReactNode, _key: string) => {
        metaParts.push(node);
    };

    const renderMetaItem = ({
        accessibilityLabel: metaAccessibilityLabel,
        children,
        key,
        onPress: onMetaPress,
    }: {
        accessibilityLabel?: string;
        children: ReactNode;
        key: string;
        onPress?: () => void;
    }) => {
        if (!onMetaPress) {
            return (
                <View key={key} style={styles.inlineMetaButton}>
                    <View style={styles.inlineMetaItem}>{children}</View>
                </View>
            );
        }
        return (
            <AppPressable
                unstable_pressDelay={0}
                scaleOnPress={false}
                key={key}
                onPress={(event) => {
                    event.stopPropagation();
                    onMetaPress();
                }}
                hitSlop={4}
                accessibilityRole="button"
                accessibilityLabel={metaAccessibilityLabel}
                style={styles.inlineMetaButton}
            >
                <View style={styles.inlineMetaItem}>
                    {children}
                </View>
            </AppPressable>
        );
    };

    if (!hideProjectMeta && project) {
        const projectLabel = section ? `${project.title} · ${section.title}` : project.title;
        addMetaPart(
            renderMetaItem({
                key: 'project',
                onPress: canNavigateMeta && onProjectPress ? () => onProjectPress(project.id) : undefined,
                accessibilityLabel: formatI18nTemplate(
                    tFallback(t, 'task.aria.openProject', 'Open project {name}'),
                    { name: projectLabel },
                ),
                children: (
                    <>
                        <View style={[styles.projectDot, { backgroundColor: projectColor || tc.tint }]} />
                        <CompactText
                            style={[styles.metaText, { color: tc.secondaryText }]}
                            numberOfLines={2}
                        >
                            {projectLabel}
                        </CompactText>
                    </>
                ),
            }),
            'project'
        );
    }

    if (!hideDetails && projectDeadlineLabel) {
        addMetaPart(
            <CompactText
                key="project-deadline"
                style={[styles.metaText, styles.dueText, { color: tc.warning }]}
                numberOfLines={2}
            >
                {projectDeadlineLabel}
            </CompactText>,
            'project-deadline'
        );
    }

    if (!hideDetails && !hideContexts && task.contexts?.length) {
        const context = task.contexts[0];
        const moreContexts = task.contexts.length - 1;
        addMetaPart(
            renderMetaItem({
                key: 'context',
                onPress: canNavigateMeta && onContextPress ? () => onContextPress(context) : undefined,
                accessibilityLabel: formatI18nTemplate(
                    tFallback(t, 'task.aria.openContext', 'Open context {name}'),
                    { name: context },
                ),
                children: (
                    <>
                        <CompactText
                            style={[styles.metaText, { color: tc.tint }]}
                            numberOfLines={2}
                        >
                            {context}
                        </CompactText>
                        {moreContexts > 0 && (
                            <CompactText style={[styles.metaText, { color: tc.secondaryText }]}>+{moreContexts}</CompactText>
                        )}
                    </>
                ),
            }),
            'context'
        );
    }

    if (!hideDetails && task.tags?.length) {
        const tag = task.tags[0];
        const moreTags = task.tags.length - 1;
        addMetaPart(
            renderMetaItem({
                key: 'tag',
                onPress: canNavigateMeta && onTagPress ? () => onTagPress(tag) : undefined,
                accessibilityLabel: formatI18nTemplate(
                    tFallback(t, 'task.aria.openTag', 'Open tag {name}'),
                    { name: tag },
                ),
                children: (
                    <>
                        <CompactText
                            style={[styles.metaText, { color: tc.tint }]}
                            numberOfLines={2}
                        >
                            {tag}
                        </CompactText>
                        {moreTags > 0 && (
                            <CompactText style={[styles.metaText, { color: tc.secondaryText }]}>+{moreTags}</CompactText>
                        )}
                    </>
                ),
            }),
            'tag'
        );
    }

    if (terminalTimestamp) {
        addMetaPart(
            renderMetaItem({
                key: terminalTimestamp.key,
                onPress: terminalTimestamp.editable && canNavigateMeta && onEditCompletedAt ? onEditCompletedAt : undefined,
                accessibilityLabel: terminalTimestamp.editable
                    ? tFallback(t, 'task.editCompletedAt', 'Edit completion time')
                    : undefined,
                children: (
                    <CompactText
                        style={[styles.metaText, { color: tc.secondaryText }]}
                    >
                        {`${terminalTimestamp.label}: ${terminalTimestamp.timestamp}`}
                    </CompactText>
                ),
            }),
            terminalTimestamp.key
        );
    }

    if (!hideDetails && dueLabel) {
        addMetaPart(
            <CompactText
                key="due"
                style={[styles.metaText, styles.dueText, { color: dueColor }]}
            >
                {dueLabel}
            </CompactText>,
            'due'
        );
    }

    if (!hideDetails && startLabel) {
        addMetaPart(
            <CompactText
                key="start"
                style={[styles.metaText, { color: tc.secondaryText }]}
            >
                {`${startDateLabel}: ${startLabel}`}
            </CompactText>,
            'start'
        );
    }

    if (!hideDetails && dateIssueLabel) {
        addMetaPart(
            <CompactText
                key="date-issue"
                style={[styles.metaText, styles.dueText, { color: tc.warning }]}
                numberOfLines={1}
            >
                {dateIssueLabel}
            </CompactText>,
            'date-issue'
        );
    }

    if (!hideDetails && recurrenceLabel) {
        addMetaPart(
            renderMetaItem({
                key: 'recurrence',
                children: (
                    <>
                        <Repeat size={12} color={tc.secondaryText} strokeWidth={2} />
                        <CompactText
                            key="recurrence-label"
                            style={[styles.metaText, { color: tc.secondaryText }]}
                            numberOfLines={2}
                        >
                            {recurrenceLabel}
                        </CompactText>
                    </>
                ),
            }),
            'recurrence'
        );
    }

    if (timeEstimateLabel) {
        addMetaPart(
            <Text key="estimate" style={[styles.metaText, { color: tc.secondaryText }]}>
                {timeEstimateLabel}
            </Text>,
            'estimate'
        );
    }

    const timeSpentLabel = !hideDetails && formatTimeSpentLabel(task.timeSpentMinutes);
    if (timeSpentLabel) {
        addMetaPart(
            renderMetaItem({
                key: 'time-spent',
                children: (
                    <>
                        <History size={12} color={tc.secondaryText} strokeWidth={2} />
                        <CompactText
                            style={[styles.metaText, { color: tc.secondaryText }]}
                            accessibilityLabel={`${tFallback(t, 'taskEdit.timeSpentLabel', 'Time Spent')}: ${timeSpentLabel}`}
                        >
                            {timeSpentLabel}
                        </CompactText>
                    </>
                ),
            }),
            'time-spent'
        );
    }

    const reduced = useReducedMotion();
    const animateChecklist = canInspectChecklist && !reduced && !selectionMode;
    const { transitioning, visible: checklistVisible } = useChecklistTransition(showChecklist, animateChecklist);
    const highlighted = selectionMode ? isMultiSelected : isHighlighted || (showFocusHighlight && canShowFocusToggle && task.isFocusedToday);
    const canComplete = Boolean(onComplete && task.status !== 'reference' && task.status !== 'archived' && !isTaskCancelled(task));
    const cardStyle = StyleSheet.flatten<ViewStyle>([
        styles.taskItem,
        transitioning && { overflow: 'hidden' },
        { backgroundColor: tc.taskItemBg, borderColor: isDark ? '#FFFFFF22' : tc.border, borderTopColor: isDark ? '#FFFFFF36' : '#FFFFFFB3' },
        isAvailableNextAction && !selectionMode && {
            backgroundColor: mixColor(tc.taskItemBg, tc.tint, isDark ? 0.08 : 0.05),
            borderColor: mixColor(tc.border, tc.tint, 0.34), borderTopColor: undefined,
        },
        highlighted && {
            borderColor: tc.tint, borderTopColor: tc.tint, backgroundColor: mixColor(tc.taskItemBg, tc.tint, isDark ? 0.14 : 0.07),
        },
    ]);
    if (completionAppearanceRef) completionAppearanceRef.current = {
        tintColor: tc.tint, checkColor: tc.success, checkForeground: tc.onTint,
    };
    return (
        <AppPressable
            style={cardStyle}
            layout={transitioning ? checklistCardLayout : undefined}
            unstable_pressDelay={0}
            cancelOnDrag
            scaleOnPress={!selectionMode}
            onPress={onPress}
            onLongPress={onLongPress}
            delayLongPress={300}
            disabled={accessibilityState?.disabled}
            accessibilityLabel={accessibilityLabel}
            accessibilityHint={accessibilityHint}
            accessibilityRole="button"
            accessibilityState={accessibilityState}
            accessibilityActions={accessibilityActions}
            onAccessibilityAction={onAccessibilityAction}
        >
            <Reanimated.View ref={completionMeasureRefs?.row} collapsable={false} pointerEvents="none"
                accessible={false} importantForAccessibility="no-hide-descendants" style={styles.completionMeasureSurface} />
            {task.priority && (
                <View
                    style={[styles.priorityStrip, { backgroundColor: TASK_PRIORITY_COLORS[task.priority] }]}
                    testID="task-priority-strip"
                    pointerEvents="none"
                />
            )}
            {canComplete || selectable || selectionMode ? (
                <View
                    testID={canInspectChecklist ? 'list-parent-completion-control' : undefined}
                    style={canInspectChecklist ? styles.listParentCompletionControl : undefined}
                >
                    {!selectionMode && canComplete && onComplete ? <MoeCheckButton particleFeedback="host" checked={task.status === 'done' || completionPending} disabled={interactionDisabled || completionPending || Boolean(completionReset)}
                        checkExit={completionCheckExit} reset={reduced ? undefined : completionReset}
                        label={task.status === 'done' ? tFallback(t, 'archived.restoreToInbox', 'Restore to Inbox') : tFallback(t, 'common.done', 'Done')}
                        onPress={onComplete} tc={tc} measurementRef={completionMeasureRefs?.check} /> :
                        <MoeSelectionIndicator selected={isMultiSelected} visible={selectionMode} reduced={reduced} tc={tc} />}
                </View>
            ) : null}
            <View style={styles.taskContent} pointerEvents={selectionMode ? 'none' : 'auto'}
                importantForAccessibility={selectionMode ? 'no-hide-descendants' : 'auto'} accessibilityElementsHidden={selectionMode}>
                <View style={styles.titleRow}>
                    <MoeCompletionTitle
                        completed={task.status === 'done' || completionPending || Boolean(!reduced && completionReset && !completionReset.releasing)}
                        style={[
                            styles.taskTitle,
                            { color: tc.text, writingDirection: textDirection, textAlign },
                            canShowFocusToggle && styles.taskTitleFlex,
                        ]}
                        numberOfLines={2}
                    >
                        {task.title}
                    </MoeCompletionTitle>
                    {canShowFocusToggle && (
                        <AppPressable
                            unstable_pressDelay={0}
                            scaleOnPress={false}
                            onPress={(event) => {
                                event.stopPropagation();
                                onToggleFocus();
                            }}
                            disabled={selectionMode || Boolean(focusToggleDisabledLabel)}
                            hitSlop={8}
                            style={[styles.focusButton, focusToggleDisabledLabel ? styles.focusButtonDisabled : null, selectionMode && styles.hiddenControl]}
                            accessibilityRole="button"
                            accessibilityState={{ disabled: Boolean(focusToggleDisabledLabel) }}
                            accessibilityLabel={focusToggleDisabledLabel
                                ?? (task.isFocusedToday ? t('agenda.removeFromFocus') : t('agenda.addToFocus'))}
                        >
                            <FocusStarIcon
                                focused={task.isFocusedToday === true}
                                inactiveColor={tc.secondaryText}
                            />
                        </AppPressable>
                    )}
                </View>
                {canInspectChecklist && !hideChecklistProgress && checklistProgress ? (
                    <MoeChecklistProgress
                        disabled={selectionMode}
                        expanded={showChecklist}
                        label={t('checklist.progress')}
                        onPress={onToggleChecklist}
                        progress={!reduced && completionReset?.finalStep && !completionReset.releasing
                            ? { total: checklistProgress.total, completed: checklistProgress.total, percent: 1 }
                            : checklistProgress}
                        tc={tc}
                    />
                ) : null}
                {!hideDetails && descriptionPreview ? (
                    <MarkdownInlineText
                        markdown={descriptionPreview}
                        tc={tc}
                        direction={textDirection}
                        style={[styles.taskDescription, { color: tc.secondaryText }]}
                        numberOfLines={1}
                    />
                ) : null}
                {!hideDetails && metaParts.length > 0 && (
                    <View style={styles.inlineMeta}>
                        {metaParts}
                    </View>
                )}
                {footerContent}
                {checklistVisible && (localChecklist || []).length > 0 && (
                    <Reanimated.View collapsable={false} entering={transitioning ? checklistEnter : undefined}
                        exiting={animateChecklist ? checklistExit : undefined} style={[styles.checklistItems, { borderColor: tc.border }]}>
                        {(localChecklist || []).map((item, index) => (
                            <ChecklistStep
                                key={item.id || index}
                                id={item.id}
                                label={item.title}
                                checked={item.isCompleted === true}
                                finalStep={!!checklistProgress && checklistProgress.completed + Number(!item.isCompleted) === checklistProgress.total}
                                disabled={checklistWriteDisabled}
                                onToggle={onToggleChecklistItem}
                                tc={tc}
                            />
                        ))}
                        {!interactionDisabled && canInspectChecklist ? (
                            <AppPressable
                                unstable_pressDelay={0}
                                scaleOnPress={false}
                                pressedColor={isDark ? 'rgba(255,255,255,.14)' : 'rgba(0,0,0,.09)'}
                                accessibilityLabel={editChecklistLabel}
                                accessibilityRole="button"
                                onPress={(event) => {
                                    event?.stopPropagation?.();
                                    onEditChecklist();
                                }}
                                disabled={selectionMode}
                                style={[styles.checklistEditButton, selectionMode && styles.hiddenControl]}
                            >
                                <Pencil size={14} color={tc.tint} strokeWidth={2.2} />
                                <Text style={[styles.checklistEditText, { color: tc.tint }]}>
                                    {editChecklistLabel}
                                </Text>
                            </AppPressable>
                        ) : null}
                    </Reanimated.View>
                )}
                {!!ageLabel && (
                    <View style={styles.staleRow}>
                        <Hourglass size={11} color={tc.secondaryText} accessible={false} />
                        <Text style={[styles.staleText, { color: tc.secondaryText }]}>{ageLabel}</Text>
                    </View>
                )}
            </View>
            {!hideStatusBadge && (
                <AppPressable
                    unstable_pressDelay={0}
                    scaleOnPress={false}
                    disabled={interactionDisabled || selectionMode}
                    pointerEvents={selectionMode ? 'none' : 'auto'}
                    importantForAccessibility={selectionMode ? 'no-hide-descendants' : 'auto'}
                    accessibilityElementsHidden={selectionMode}
                    onPress={interactionDisabled || selectionMode ? undefined : (event) => {
                        event.stopPropagation();
                        onOpenStatusMenu();
                    }}
                    hitSlop={8}
                    style={[
                        statusBadgeAsIcon
                            ? styles.statusIconButton
                            : [
                                styles.statusBadge,
                                { backgroundColor: statusColors.bg, borderColor: statusColors.border },
                            ],
                        selectionMode && styles.hiddenControl,
                    ]}
                    accessibilityLabel={formatI18nTemplate(
                        tFallback(t, 'task.aria.changeStatus', 'Change status. Current status: {status}'),
                        { status: t(`status.${task.status}`) },
                    )}
                    accessibilityHint={tFallback(
                        t,
                        'task.aria.changeStatusHint',
                        'Double-tap to open status menu',
                    )}
                    accessibilityRole="button"
                    accessibilityState={interactionDisabled ? { disabled: true } : undefined}
                >
                    {statusBadgeAsIcon ? (
                        <CircleDot size={20} color={statusColors.text} strokeWidth={2} />
                    ) : (
                        <Text style={[styles.statusText, { color: statusColors.text }]}>
                            {t(`status.${task.status}`)}
                        </Text>
                    )}
                </AppPressable>
            )}
        </AppPressable>
    );
}
