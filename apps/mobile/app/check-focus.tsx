import React, { useState, useEffect, useCallback, useRef } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, TextInput } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { generateUUID, getPendingInitialStoreLoad, tFallback, useTaskStore } from '@mindwtr/core';
import type { Task } from '@mindwtr/core';
import { Check, Trash2, Plus } from 'lucide-react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLanguage } from '../contexts/language-context';
import { useToast } from '../contexts/toast-context';
import { settleStoreAction } from '../components/store-action-result';
import { useThemeColors } from '../hooks/use-theme-colors';
import { resolveMobileRecoveryMessage } from '../moe/recovery-text';

type Checklist = NonNullable<Task['checklist']>;

export default function FocusChecklistPage() {
    const { id } = useLocalSearchParams();
    const taskId = Array.isArray(id) ? id[0] : id;
    const router = useRouter();
    const { t, language } = useLanguage();
    const tc = useThemeColors();
    const storeTask = useTaskStore(useCallback(
        (state) => state.tasks.find((candidate) => candidate.id === taskId),
        [taskId]
    ));
    const updateTask = useTaskStore((state) => state.updateTask);
    const [task, setTask] = useState(storeTask);
    const { showToast } = useToast();

    // Local state for immediate feedback
    const [checklist, setChecklist] = useState(task?.checklist || []);
    const pendingDraft = useRef<{
        taskId: string;
        settled: Promise<{ ok: boolean; base: Checklist }>;
    } | null>(null);
    const latestEdit = useRef(0);
    const addItemLabel = tFallback(t, 'taskEdit.addItem', 'Add Item');
    const deleteLabel = tFallback(t, 'common.delete', 'Delete');
    const itemNameLabel = tFallback(t, 'taskEdit.itemNamePlaceholder', 'Item name');

    const showChecklistError = (message?: string) => {
        showToast({
            title: tFallback(t, 'common.error', 'Error'),
            message: message || tFallback(t, 'task.updateFailed', 'Could not update task.'),
            tone: 'error',
            durationMs: 4200,
        });
    };

    useEffect(() => {
        if (storeTask) {
            setTask(storeTask);
            if (pendingDraft.current?.taskId !== storeTask.id) setChecklist(storeTask.checklist || []);
        }
    }, [storeTask]);

    // Ordinary failed writes roll back. A startup conflict retains the user's
    // typed draft so a missing or changed row can be reviewed after recovery.
    const commitChecklist = (newList: Checklist) => {
        if (!task) return;
        const previous = checklist;
        const preceding = pendingDraft.current?.taskId === task.id ? pendingDraft.current : null;
        const protectedEdit = Boolean(preceding || getPendingInitialStoreLoad());
        const edit = ++latestEdit.current;
        setChecklist(newList);
        const submit = async (base: Checklist) => {
            const outcome = await settleStoreAction(() => protectedEdit
                ? updateTask(task.id, { checklist: newList }, { checklist: base })
                : updateTask(task.id, { checklist: newList }));
            if (edit === latestEdit.current) {
                if (outcome.ok && protectedEdit) {
                    pendingDraft.current = null;
                    setChecklist(useTaskStore.getState()._tasksById.get(task.id)?.checklist ?? []);
                } else if (!outcome.ok) {
                    if (!protectedEdit) setChecklist(previous);
                    showChecklistError(resolveMobileRecoveryMessage(outcome.code ?? outcome.cause, language) ?? outcome.message);
                }
            }
            return { ok: outcome.ok, base };
        };
        // A successful preceding gesture advances the visible edit's base. A
        // failed gesture keeps its original base across further keystrokes.
        const settled = preceding
            ? preceding.settled.then((last) => submit(last.ok ? previous : last.base))
            : submit(previous);
        if (protectedEdit) pendingDraft.current = { taskId: task.id, settled };
    };

    const handleToggle = (index: number) => {
        commitChecklist(checklist.map((item, itemIndex) => (
            itemIndex === index ? { ...item, isCompleted: !item.isCompleted } : item
        )));
    };

    const handleAddItem = () => {
        commitChecklist([...checklist, { id: generateUUID(), title: '', isCompleted: false }]);
    };

    const handleUpdateItem = (index: number, text: string) => {
        commitChecklist(checklist.map((item, itemIndex) => (
            itemIndex === index ? { ...item, title: text } : item
        )));
    };

    const handleDeleteItem = (index: number) => {
        commitChecklist(checklist.filter((_, i) => i !== index));
    };

    if (!task) return (
        <SafeAreaView style={[styles.container, { backgroundColor: tc.bg }]}>
            <Text style={[styles.missingText, { color: tc.text }]}>
                {tFallback(t, 'list.noTasks', 'No tasks found')}
            </Text>
        </SafeAreaView>
    );

    return (
        <SafeAreaView style={[styles.container, { backgroundColor: tc.bg }]}>
            <View style={[styles.header, { borderBottomColor: tc.border }]}>
                <TouchableOpacity
                    onPress={() => router.back()}
                    style={styles.backBtn}
                    accessibilityRole="button"
                    accessibilityLabel={tFallback(t, 'common.back', 'Back')}
                    hitSlop={10}
                >
                    <Ionicons name="chevron-back" color={tc.text} size={24} />
                </TouchableOpacity>
            </View>

            <View style={styles.titleContainer}>
                <Text style={[styles.taskTitle, { color: tc.text }]}>{task.title}</Text>
            </View>

            <ScrollView style={styles.content}>
                <View style={styles.checklistContainer}>
                    {checklist.length === 0 && (
                        <Text style={[styles.emptyText, { color: tc.secondaryText }]}>
                            {tFallback(t, 'taskEdit.noChecklistItems', 'No checklist items')}
                        </Text>
                    )}

                    {checklist.map((item, index) => (
                        <View key={item.id || index} style={[styles.itemRow, { borderBottomColor: tc.border }]}>
                            <TouchableOpacity
                                onPress={() => handleToggle(index)}
                                style={[
                                    styles.checkbox,
                                    { borderColor: tc.tint },
                                    item.isCompleted && { backgroundColor: tc.tint },
                                ]}
                                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                                activeOpacity={0.6}
                                accessibilityRole="checkbox"
                                accessibilityState={{ checked: item.isCompleted }}
                                accessibilityLabel={item.title.trim() || itemNameLabel}
                            >
                                {item.isCompleted && <Check color={tc.onTint} size={18} />}
                            </TouchableOpacity>

                            <TextInput
                                style={[
                                    styles.input,
                                    { color: item.isCompleted ? tc.secondaryText : tc.text },
                                    item.isCompleted && styles.inputCompleted,
                                ]}
                                value={item.title}
                                onChangeText={(text) => handleUpdateItem(index, text)}
                                placeholder={itemNameLabel}
                                placeholderTextColor={tc.secondaryText}
                                accessibilityLabel={itemNameLabel}
                                multiline
                            />

                            <TouchableOpacity
                                onPress={() => handleDeleteItem(index)}
                                style={styles.deleteBtn}
                                accessibilityRole="button"
                                accessibilityLabel={`${deleteLabel}: ${item.title.trim() || itemNameLabel}`}
                            >
                                <Trash2 color={tc.secondaryText} size={20} />
                            </TouchableOpacity>
                        </View>
                    ))}

                    <TouchableOpacity
                        style={styles.addBtn}
                        onPress={handleAddItem}
                        accessibilityRole="button"
                        accessibilityLabel={addItemLabel}
                    >
                        <Plus color={tc.tint} size={20} />
                        <Text style={[styles.addBtnText, { color: tc.tint }]}>{addItemLabel}</Text>
                    </TouchableOpacity>
                </View>

                {/* Bottom spacer */}
                <View style={{ height: 100 }} />
            </ScrollView>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
    },
    missingText: {
        padding: 20,
        fontSize: 16,
    },
    header: {
        paddingHorizontal: 16,
        paddingVertical: 10,
        borderBottomWidth: 1,
    },
    backBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
    },
    titleContainer: {
        padding: 20,
        paddingBottom: 10,
    },
    taskTitle: {
        fontSize: 28,
        fontWeight: 'bold',
    },
    content: {
        flex: 1,
        paddingHorizontal: 20,
    },
    checklistContainer: {
        marginTop: 10,
    },
    emptyText: {
        fontStyle: 'italic',
        marginTop: 10,
    },
    itemRow: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 12,
        borderBottomWidth: 1,
    },
    checkbox: {
        width: 24,
        height: 24,
        borderRadius: 9,
        borderWidth: 1.8,
        alignItems: 'center',
        justifyContent: 'center',
        marginRight: 12,
    },
    input: {
        flex: 1,
        fontSize: 18,
        paddingVertical: 0, // Fix alignment
    },
    inputCompleted: {
        textDecorationLine: 'line-through',
    },
    deleteBtn: {
        padding: 12,
    },
    addBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        paddingVertical: 20,
    },
    addBtnText: {
        fontSize: 16,
        fontWeight: '500',
    },
});
