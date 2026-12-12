import { isTaskActionable, tFallback, type Project, type Task, type TaskStatus } from '@mindwtr/core';
import {
    ArrowLeft, BookOpen, CalendarDays, Check, Folder, Hourglass, Inbox, Star, X, Zap,
} from 'lucide-react-native';
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppPressable } from '../app-pressable';
import { useReducedMotion } from '../../hooks/use-reduced-motion';
import { useStatusColors } from '../../hooks/use-status-colors';
import type { ThemeColors } from '../../hooks/use-theme-colors';
import { GlassSurface } from '../../moe/glass/GlassSurface';
import { useMoePreferences } from '../../moe/preferences';
import { MOE_VISUAL } from '../../moe/visual-system';

interface SwipeableTaskItemStatusMenuProps {
    onBackdatedComplete?: () => void;
    onClose: () => void;
    onStatusChange: (status: TaskStatus) => void;
    onMoveToNext: () => void;
    onToggleFocus: () => void;
    onAssignProject: (projectId: string) => void;
    task: Task;
    projects: Project[];
    canEdit: boolean;
    isDark: boolean;
    tc: ThemeColors;
    language: string;
    t: (key: string) => string;
}

const QUICK_STATUS_OPTIONS = ['inbox', 'next', 'waiting', 'someday', 'done', 'reference'] as const;

export function SwipeableTaskItemStatusMenu({
    onBackdatedComplete, onClose, onStatusChange, onMoveToNext, onToggleFocus, onAssignProject,
    task, projects, canEdit, isDark, tc, language, t,
}: SwipeableTaskItemStatusMenuProps) {
    const [choosingProject, setChoosingProject] = useState(false);
    const insets = useSafeAreaInsets();
    const statusColors = useStatusColors();
    const preferences = useMoePreferences();
    const reduced = useReducedMotion();
    const entry = useRef(new Animated.Value(reduced ? 1 : 0)).current;
    useEffect(() => {
        if (reduced) {
            entry.setValue(1);
            return;
        }
        const animation = Animated.spring(entry, { toValue: 1, ...MOE_VISUAL.motion.sheetSpring, useNativeDriver: true });
        animation.start();
        return () => animation.stop();
    }, [entry, reduced]);

    const closeAfter = (action: () => void) => () => {
        action();
        onClose();
    };
    const projectLabel = language === 'zh-Hant' ? '歸入清單…' : language.startsWith('zh') ? '归入清单…'
        : language === 'en' ? 'File in a list…' : t('taskEdit.projectLabel') + '…';
    const focusLabel = language === 'zh-Hant' ? (task.isFocusedToday ? '取消重點' : '加入今天重點')
        : language.startsWith('zh') ? (task.isFocusedToday ? '取消重点' : '加入今天重点')
        : tFallback(t, task.isFocusedToday ? 'agenda.removeFromFocus' : 'agenda.addToFocus', task.isFocusedToday ? 'Remove from focus' : 'Add to focus');
    const moveLabel = tFallback(t, 'waiting.moveToNext', 'Move to Next');
    const closeLabel = tFallback(t, 'common.close', 'Close');
    const secondary = { borderColor: tc.border, backgroundColor: tc.cardBg };
    const statusIcons = { inbox: Inbox, next: Zap, waiting: Hourglass, someday: CalendarDays, done: Check, reference: BookOpen };
    const assignable = choosingProject ? projects.filter(project => project.status === 'active' && !project.deletedAt && !project.purgedAt) : [];
    return (
        <Modal transparent visible statusBarTranslucent navigationBarTranslucent animationType="none" onRequestClose={onClose}>
            <View style={[styles.overlay, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 8 }]}>
                <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessible={false}
                    importantForAccessibility="no" />
                <Animated.View accessibilityViewIsModal style={[styles.sheet, {
                    opacity: entry.interpolate({ inputRange: [0, 0.7, 1], outputRange: [0, 1, 1], extrapolate: 'clamp' }),
                    transform: [{ translateY: entry.interpolate({ inputRange: [0, 1], outputRange: [36, 0] }) }],
                }]}>
                    <GlassSurface mode={preferences.glass} dark={isDark} reducedMotion={reduced} samplingEnabled
                        cornerRadius={28} style={[styles.glass, { borderColor: tc.border }]}>
                        <View style={styles.header}>
                            {choosingProject && <AppPressable accessibilityRole="button" accessibilityLabel={tFallback(t, 'common.back', 'Back')}
                                style={[styles.circle, secondary]} onPress={() => setChoosingProject(false)}>
                                <ArrowLeft size={19} color={tc.text} />
                            </AppPressable>}
                            <Text style={[styles.title, { color: tc.text }]} numberOfLines={2} accessibilityRole="header">{task.title}</Text>
                            <AppPressable accessibilityRole="button" accessibilityLabel={closeLabel} style={[styles.circle, secondary]} onPress={onClose}>
                                <X size={19} color={tc.text} />
                            </AppPressable>
                        </View>
                        <ScrollView bounces={false} contentContainerStyle={styles.body}>
                            {choosingProject ? <>
                                <Text style={[styles.heading, { color: tc.secondaryText }]} accessibilityRole="header">{projectLabel}</Text>
                                {assignable.length === 0 && <Text style={[styles.empty, { color: tc.secondaryText }]}>{tFallback(t, 'projects.noProjects', 'No lists yet')}</Text>}
                                {assignable.map(project => (
                                    <AppPressable key={project.id} accessibilityRole="button" accessibilityLabel={project.title}
                                        accessibilityState={{ selected: project.id === task.projectId }}
                                        style={[styles.choice, secondary]}
                                        onPress={closeAfter(() => onAssignProject(project.id))}>
                                        <Folder size={18} color={tc.tint} />
                                        <Text style={[styles.choiceText, { color: tc.text }]} numberOfLines={2}>{project.title}</Text>
                                        {project.id === task.projectId && <Check size={16} color={tc.tint} />}
                                    </AppPressable>
                                ))}
                            </> : <>
                                {canEdit && isTaskActionable(task) && <>
                                    {task.status !== 'next' && <AppPressable accessibilityRole="button" accessibilityLabel={moveLabel}
                                        style={[styles.primary, { backgroundColor: tc.tint }]} onPress={closeAfter(onMoveToNext)}>
                                        <Zap size={18} color={tc.onTint} />
                                        <Text style={[styles.actionText, { color: tc.onTint }]}>{moveLabel}</Text>
                                    </AppPressable>}
                                    <View style={styles.grid}>
                                        <AppPressable accessibilityRole="button" accessibilityLabel={focusLabel}
                                            style={[styles.tile, secondary]} onPress={closeAfter(onToggleFocus)}>
                                            <Star size={17} color={tc.tint} fill={task.isFocusedToday ? tc.tint : 'transparent'} />
                                            <Text style={[styles.actionText, { color: tc.text }]}>{focusLabel}</Text>
                                        </AppPressable>
                                        <AppPressable accessibilityRole="button" accessibilityLabel={projectLabel}
                                            style={[styles.tile, secondary]} onPress={() => setChoosingProject(true)}>
                                            <Folder size={17} color={tc.tint} />
                                            <Text style={[styles.actionText, { color: tc.text }]}>{projectLabel}</Text>
                                        </AppPressable>
                                    </View>
                                </>}
                                <Text style={[styles.heading, { color: tc.secondaryText }]} accessibilityRole="header">{t('taskStatus.changeStatus')}</Text>
                                <View style={styles.grid}>
                                    {QUICK_STATUS_OPTIONS.map(status => {
                                        const selected = task.status === status;
                                        const Icon = statusIcons[status];
                                        const colors = statusColors[status];
                                        return (
                                            <AppPressable key={status} accessibilityRole="button" accessibilityLabel={t(`status.${status}`)}
                                                accessibilityState={{ selected }}
                                                accessibilityHint={status === 'done' && onBackdatedComplete
                                                    ? tFallback(t, 'task.completeBackdateHintMobile', 'Long-press to complete with a different time')
                                                    : undefined}
                                                onLongPress={status === 'done' && onBackdatedComplete ? closeAfter(onBackdatedComplete) : undefined}
                                                onPress={closeAfter(() => onStatusChange(status))}
                                                style={[styles.tile, secondary, selected && { backgroundColor: colors.bg, borderColor: colors.text }]}>
                                                <Icon size={17} color={colors.text} />
                                                <Text style={[styles.actionText, { color: tc.text }]}>{t(`status.${status}`)}</Text>
                                            </AppPressable>
                                        );
                                    })}
                                </View>
                            </>}
                        </ScrollView>
                    </GlassSurface>
                </Animated.View>
            </View>
        </Modal>
    );
}

const styles = StyleSheet.create({
    overlay: { flex: 1, justifyContent: 'flex-end', alignItems: 'center', paddingHorizontal: 12, backgroundColor: 'rgba(0,0,0,0.38)' },
    sheet: { width: '100%', maxWidth: 520, maxHeight: '100%', flexShrink: 1 },
    glass: { padding: 16, flexShrink: 1, borderWidth: StyleSheet.hairlineWidth },
    header: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 },
    title: { flex: 1, fontSize: 18, fontWeight: '700' },
    circle: { width: 44, height: 44, borderRadius: 22, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
    body: { gap: 8 },
    primary: { minHeight: 48, borderRadius: 16, padding: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
    grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    tile: { flexBasis: '43%', flexGrow: 1, minHeight: 46, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth,
        flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 10, paddingVertical: 8 },
    actionText: { flexShrink: 1, textAlign: 'center', fontSize: 14, fontWeight: '600' },
    heading: { marginTop: 4, fontSize: 13, fontWeight: '600' },
    choice: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 16,
        borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 12, paddingVertical: 8 },
    choiceText: { flex: 1, fontSize: 15, fontWeight: '500' },
    empty: { paddingVertical: 10 },
});
