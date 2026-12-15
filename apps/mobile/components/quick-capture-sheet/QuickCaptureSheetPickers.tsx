import { MOE_VISUAL } from '@/moe/visual-system';
import React from 'react';
import { ActivityIndicator, FlatList, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { AppPressable } from '@/components/app-pressable';
import DateTimePicker from '@react-native-community/datetimepicker';
import type { Area, Project, TaskPriority } from '@mindwtr/core';
import { Check, Plus } from 'lucide-react-native';
import { PriorityFlag } from '@/components/priority-flag';
import type { ThemeColors } from '@/hooks/use-theme-colors';
import { styles } from './quick-capture-sheet.styles';

interface QuickCaptureSheetPickersProps {
  filteredAreas: Area[];
  areaQuery?: string;
  contextInputRef: React.RefObject<TextInput | null>;
  contextOptionsLoading: boolean;
  contextQuery: string;
  contextTags: string[];
  filteredContexts: string[];
  filteredProjects: Project[];
  projectAreas?: Area[];
  selectedProjectId?: string | null;
  hasAddableContextTokens: boolean;
  hasExactAreaMatch?: boolean;
  hasExactProjectMatch: boolean;
  onAddContextFromQuery: () => void;
  onCloseAreaPicker: () => void;
  onCloseContextPicker: () => void;
  onClosePriorityPicker: () => void;
  onCloseProjectPicker: () => void;
  onClearContexts: () => void;
  onAreaQueryChange?: (value: string) => void;
  onContextQueryChange: (value: string) => void;
  onProjectQueryChange: (value: string) => void;
  onRemoveContext: (token: string) => void;
  onSelectArea: (areaId: string | null) => void;
  onSelectContext: (token: string) => void;
  onSelectPriority: (priority: TaskPriority | null) => void;
  onSelectProject: (projectId: string | null) => void;
  onSubmitAreaQuery?: () => void;
  onSubmitContextQuery: () => void;
  onSubmitProjectQuery: () => void;
  pendingStartDate: Date | null;
  pickerLayer?: 'all' | 'date' | 'overlay';
  overlayKeyboardInset?: number;
  prioritiesEnabled: boolean;
  priorityOptions: TaskPriority[];
  projectQuery: string;
  selectedAreaId: string | null;
  selectedPriority: TaskPriority | null;
  showAreaPicker: boolean;
  showContextPicker: boolean;
  showDatePicker: boolean;
  showDueTimePicker: boolean;
  showPriorityPicker: boolean;
  showProjectPicker: boolean;
  startPickerMode: 'date' | 'time' | null;
  startTime: Date | null;
  dueDate: Date | null;
  dueDateHasTime?: boolean;
  onDueDateChange: (event: { type: string }, selectedDate?: Date) => void;
  onDueTimeChange: (event: { type: string }, selectedDate?: Date) => void;
  onStartTimeChange: (event: { type: string }, selectedDate?: Date) => void;
  t: (key: string) => string;
  tc: ThemeColors;
}

export function QuickCaptureSheetPickers({
  areaQuery = '',
  filteredAreas,
  contextInputRef,
  contextOptionsLoading,
  contextQuery,
  contextTags,
  dueDate,
  dueDateHasTime,
  filteredContexts,
  filteredProjects,
  projectAreas = [],
  selectedProjectId,
  hasAddableContextTokens,
  hasExactAreaMatch = false,
  hasExactProjectMatch,
  onAddContextFromQuery,
  onCloseAreaPicker,
  onCloseContextPicker,
  onClosePriorityPicker,
  onCloseProjectPicker,
  onClearContexts,
  onAreaQueryChange = () => {},
  onContextQueryChange,
  onDueDateChange,
  onDueTimeChange,
  onProjectQueryChange,
  onRemoveContext,
  onSelectArea,
  onSelectContext,
  onSelectPriority,
  onSelectProject,
  onStartTimeChange,
  onSubmitAreaQuery = () => {},
  onSubmitContextQuery,
  onSubmitProjectQuery,
  pendingStartDate,
  pickerLayer = 'all',
  overlayKeyboardInset = 0,
  prioritiesEnabled,
  priorityOptions,
  projectQuery,
  selectedAreaId,
  selectedPriority,
  showAreaPicker,
  showContextPicker,
  showDatePicker,
  showDueTimePicker,
  showPriorityPicker,
  showProjectPicker,
  startPickerMode,
  startTime,
  t,
  tc,
}: QuickCaptureSheetPickersProps) {
  const showDateLayer = pickerLayer !== 'overlay';
  const showOverlayLayer = pickerLayer !== 'date';
  // iOS pickers sit outside the body's KeyboardAvoidingView, so they need this
  // inset. Android's measured viewport excludes the IME; its caller passes zero.
  const overlayStyle = overlayKeyboardInset > 0
    ? [styles.overlay, { paddingBottom: overlayKeyboardInset }]
    : styles.overlay;
  const trimmedAreaQuery = areaQuery.trim();
  const projectAreaLabels = showProjectPicker ? new Map(projectAreas.map((area) => [area.id, area.name])) : null;
  const projectSubtitle = (project: Project) => (project.areaId ? projectAreaLabels?.get(project.areaId) : null) || t('taskEdit.noAreaOption');

  return (
    <>
      {showDateLayer && showDatePicker && (
        <DateTimePicker
          value={dueDate ?? new Date()}
          mode="date"
          neutralButton={Platform.OS === 'android' && dueDate ? { label: t('common.clear') } : undefined}
          display={Platform.OS === 'ios' ? 'inline' : 'default'}
          onChange={onDueDateChange}
        />
      )}

      {showDateLayer && showDueTimePicker && (
        <DateTimePicker
          value={dueDate ?? new Date()}
          mode="time"
          neutralButton={Platform.OS === 'android' && dueDateHasTime ? { label: t('common.clear') } : undefined}
          display={Platform.OS === 'ios' ? 'spinner' : 'default'}
          onChange={onDueTimeChange}
        />
      )}

      {showDateLayer && startPickerMode && (
        <DateTimePicker
          value={(() => {
            if (Platform.OS === 'ios') return startTime ?? new Date();
            if (startPickerMode === 'time') return pendingStartDate ?? startTime ?? new Date();
            return startTime ?? new Date();
          })()}
          mode={Platform.OS === 'ios' ? 'datetime' : startPickerMode}
          display={Platform.OS === 'ios' ? 'inline' : 'default'}
          onChange={onStartTimeChange}
        />
      )}

      {showOverlayLayer && showContextPicker && (
        <View style={overlayStyle} accessibilityViewIsModal>
          <Pressable
            unstable_pressDelay={0}
            style={styles.overlayBackdrop}
            onPress={onCloseContextPicker}
            accessibilityRole="button"
            accessibilityLabel={t('common.close')}
          />
          <View style={[styles.pickerCard, { backgroundColor: tc.cardBg, borderColor: tc.border }]}>
            <Text style={[styles.pickerTitle, { color: tc.text }]} accessibilityRole="header">{t('taskEdit.contextsLabel')}</Text>
            <TextInput
              ref={contextInputRef}
              value={contextQuery}
              onChangeText={onContextQueryChange}
              placeholder={t('taskEdit.contextsPlaceholder')}
              placeholderTextColor={tc.secondaryText}
              style={[styles.pickerInput, { backgroundColor: tc.inputBg, borderColor: tc.border, color: tc.text }]}
              onSubmitEditing={onSubmitContextQuery}
              returnKeyType="done"
              blurOnSubmit={false}
              submitBehavior="submit"
            />
            {hasAddableContextTokens && contextQuery.trim() && (
              <AppPressable
                onPress={onAddContextFromQuery}
                style={styles.pickerRow}
                accessibilityRole="button"
                accessibilityLabel={`${t('common.add')}: ${contextQuery.trim()}`}
              >
                <Plus size={16} color={tc.tint} accessible={false} />
                <Text style={[styles.pickerRowText, { color: tc.tint }]}>{contextQuery.trim()}</Text>
              </AppPressable>
            )}
            {contextTags.length > 0 && (
              <ScrollView style={styles.selectedContextScroll} contentContainerStyle={styles.selectedContextWrap}
                keyboardShouldPersistTaps="handled">
                {contextTags.map((token) => (
                  <AppPressable
                    key={token}
                    onPress={() => onRemoveContext(token)}
                    style={[styles.selectedContextChip, { backgroundColor: tc.filterBg, borderColor: tc.border }]}
                    accessibilityRole="button"
                    accessibilityLabel={`${t('common.delete')}: ${token}`}
                  >
                    <Text style={[styles.selectedContextChipText, { color: tc.text }]}>{token}</Text>
                  </AppPressable>
                ))}
              </ScrollView>
            )}
            <FlatList
              style={[styles.pickerList, { borderColor: tc.border }]}
              accessibilityRole="list"
              accessibilityLabel={t('taskEdit.contextsLabel')}
              contentContainerStyle={styles.pickerListContent}
              data={filteredContexts}
              keyExtractor={(token) => token}
              keyboardShouldPersistTaps="handled"
              ListHeaderComponent={(
                <AppPressable
                  onPress={() => {
                    onClearContexts();
                    onCloseContextPicker();
                  }}
                  style={styles.pickerRow}
                  accessibilityRole="button"
                  accessibilityLabel={t('common.clear')}
                >
                  <Text style={[styles.pickerRowText, { color: tc.text }]}>{t('common.clear')}</Text>
                </AppPressable>
              )}
              ListEmptyComponent={contextOptionsLoading ? (
                <View style={styles.pickerRow}>
                  <ActivityIndicator color={tc.tint} />
                </View>
              ) : null}
              renderItem={({ item: token }) => (
                <AppPressable
                  onPress={() => onSelectContext(token)}
                  style={[
                    styles.pickerRow,
                    contextTags.some((item) => item.toLowerCase() === token.toLowerCase())
                      ? { backgroundColor: tc.filterBg, borderRadius: MOE_VISUAL.controlRadius }
                      : null,
                  ]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: contextTags.some((item) => item.toLowerCase() === token.toLowerCase()) }}
                  accessibilityLabel={
                    contextTags.some((item) => item.toLowerCase() === token.toLowerCase())
                      ? `${t('common.delete')}: ${token}`
                      : `${t('common.add')}: ${token}`
                  }
                >
                  <Text style={[styles.pickerRowText, { color: tc.text }]}>{token}</Text>
                  {contextTags.some((item) => item.toLowerCase() === token.toLowerCase()) ? (
                    <Check size={16} color={tc.tint} accessible={false} />
                  ) : null}
                </AppPressable>
              )}
              removeClippedSubviews={false}
            />
          </View>
        </View>
      )}

      {showOverlayLayer && showAreaPicker && (
        <View style={overlayStyle} accessibilityViewIsModal>
          <Pressable
            unstable_pressDelay={0}
            style={styles.overlayBackdrop}
            onPress={onCloseAreaPicker}
            accessibilityRole="button"
            accessibilityLabel={t('common.close')}
          />
          <View style={[styles.pickerCard, { backgroundColor: tc.cardBg, borderColor: tc.border }]}>
            <Text style={[styles.pickerTitle, { color: tc.text }]} accessibilityRole="header">{t('taskEdit.areaLabel')}</Text>
            <TextInput
              value={areaQuery}
              onChangeText={onAreaQueryChange}
              placeholder={t('common.search')}
              placeholderTextColor={tc.secondaryText}
              style={[styles.pickerInput, { backgroundColor: tc.inputBg, borderColor: tc.border, color: tc.text }]}
              onSubmitEditing={onSubmitAreaQuery}
              returnKeyType="done"
              blurOnSubmit
              accessibilityLabel={t('taskEdit.areaLabel')}
            />
            {!hasExactAreaMatch && trimmedAreaQuery && (
              <AppPressable
                onPress={onSubmitAreaQuery}
                style={styles.pickerRow}
                accessibilityRole="button"
                accessibilityLabel={`${t('areas.create')}: ${trimmedAreaQuery}`}
              >
                <Plus size={16} color={tc.tint} accessible={false} />
                <Text style={[styles.pickerRowText, { color: tc.tint }]}>{t('areas.create')} &quot;{trimmedAreaQuery}&quot;</Text>
              </AppPressable>
            )}
            <FlatList
              style={[styles.pickerList, { borderColor: tc.border }]}
              accessibilityRole="list"
              accessibilityLabel={t('taskEdit.areaLabel')}
              contentContainerStyle={styles.pickerListContent}
              data={filteredAreas}
              keyExtractor={(area) => area.id}
              keyboardShouldPersistTaps="handled"
              ListHeaderComponent={(
                <AppPressable
                  onPress={() => onSelectArea(null)}
                  style={styles.pickerRow}
                  accessibilityRole="button"
                  accessibilityLabel={t('taskEdit.noAreaOption')}
                >
                  <Text style={[styles.pickerRowText, { color: tc.text }]}>{t('taskEdit.noAreaOption')}</Text>
                </AppPressable>
              )}
              renderItem={({ item: area }) => (
                <AppPressable
                  onPress={() => onSelectArea(area.id)}
                  style={[
                    styles.pickerRow,
                    selectedAreaId === area.id ? { backgroundColor: tc.filterBg, borderRadius: MOE_VISUAL.controlRadius } : null,
                  ]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: selectedAreaId === area.id }}
                  accessibilityLabel={area.name}
                >
                  <Text style={[styles.pickerRowText, { color: tc.text }]}>{area.name}</Text>
                  {selectedAreaId === area.id ? <Check size={16} color={tc.tint} accessible={false} /> : null}
                </AppPressable>
              )}
              removeClippedSubviews={false}
            />
          </View>
        </View>
      )}

      {showOverlayLayer && showProjectPicker && (
        <View style={overlayStyle} accessibilityViewIsModal>
          <Pressable
            unstable_pressDelay={0}
            style={styles.overlayBackdrop}
            onPress={onCloseProjectPicker}
            accessibilityRole="button"
            accessibilityLabel={t('common.close')}
          />
          <View style={[styles.pickerCard, { backgroundColor: tc.cardBg, borderColor: tc.border }]}>
            <Text style={[styles.pickerTitle, { color: tc.text }]} accessibilityRole="header">{t('taskEdit.projectLabel')}</Text>
            <TextInput
              value={projectQuery}
              onChangeText={onProjectQueryChange}
              placeholder={t('projects.addPlaceholder')}
              placeholderTextColor={tc.secondaryText}
              style={[styles.pickerInput, { backgroundColor: tc.inputBg, borderColor: tc.border, color: tc.text }]}
              onSubmitEditing={onSubmitProjectQuery}
              returnKeyType="done"
              blurOnSubmit
            />
            {!hasExactProjectMatch && projectQuery.trim() && (
              <AppPressable
                onPress={onSubmitProjectQuery}
                style={styles.pickerRow}
                accessibilityRole="button"
                accessibilityLabel={`${t('projects.create')}: ${projectQuery.trim()}`}
              >
                <Plus size={16} color={tc.tint} accessible={false} />
                <Text style={[styles.pickerRowText, { color: tc.tint }]}>{t('projects.create')} &quot;{projectQuery.trim()}&quot;</Text>
              </AppPressable>
            )}
            <FlatList
              style={[styles.pickerList, { borderColor: tc.border }]}
              accessibilityRole="list"
              accessibilityLabel={t('taskEdit.projectLabel')}
              contentContainerStyle={styles.pickerListContent}
              data={filteredProjects}
              keyExtractor={(project) => project.id}
              keyboardShouldPersistTaps="handled"
              ListHeaderComponent={(
                <AppPressable
                  onPress={() => onSelectProject(null)}
                  style={styles.pickerRow}
                  accessibilityRole="button"
                  accessibilityLabel={t('taskEdit.noProjectOption')}
                >
                  <Text style={[styles.pickerRowText, { color: tc.text }]}>{t('taskEdit.noProjectOption')}</Text>
                </AppPressable>
              )}
              renderItem={({ item: project }) => (
                <AppPressable
                  onPress={() => onSelectProject(project.id)}
                  style={styles.pickerRow}
                  accessibilityRole="button"
                  accessibilityLabel={`${project.title}, ${projectSubtitle(project)}`}
                  accessibilityState={{ selected: selectedProjectId === project.id }}
                >
                  <View style={styles.pickerRowContent}>
                    <Text style={[styles.pickerRowText, { color: tc.text }]}>{project.title}</Text>
                    <Text style={[styles.pickerRowSubtitle, { color: tc.secondaryText }]}>{projectSubtitle(project)}</Text>
                  </View>
                  {selectedProjectId === project.id ? <Check size={16} color={tc.tint} accessible={false} /> : null}
                </AppPressable>
              )}
              removeClippedSubviews={false}
            />
          </View>
        </View>
      )}

      {showOverlayLayer && prioritiesEnabled && showPriorityPicker && (
        <View style={overlayStyle} accessibilityViewIsModal>
          <Pressable
            unstable_pressDelay={0}
            style={styles.overlayBackdrop}
            onPress={onClosePriorityPicker}
            accessibilityRole="button"
            accessibilityLabel={t('common.close')}
          />
          <View style={[styles.pickerCard, { backgroundColor: tc.cardBg, borderColor: tc.border }]}>
            <Text style={[styles.pickerTitle, { color: tc.text }]} accessibilityRole="header">{t('taskEdit.priorityLabel')}</Text>
            <AppPressable
              onPress={() => onSelectPriority(null)}
              style={styles.pickerRow}
              accessibilityRole="button"
              accessibilityLabel={t('common.none')}
            >
              <PriorityFlag priority={null} color={tc.text} />
              <Text style={[styles.pickerRowText, { color: tc.text }]}>{t('common.none')}</Text>
            </AppPressable>
            {priorityOptions.map((option) => (
              <AppPressable
                key={option}
                onPress={() => onSelectPriority(option)}
                style={[
                  styles.pickerRow,
                  selectedPriority === option ? { backgroundColor: tc.filterBg, borderRadius: MOE_VISUAL.controlRadius } : null,
                ]}
                accessibilityRole="button"
                accessibilityState={{ selected: selectedPriority === option }}
                accessibilityLabel={t(`priority.${option}`)}
              >
                <PriorityFlag priority={option} />
                <Text style={[styles.pickerRowText, { color: tc.text }]}>{t(`priority.${option}`)}</Text>
                {selectedPriority === option ? <Check size={16} color={tc.tint} accessible={false} /> : null}
              </AppPressable>
            ))}
          </View>
        </View>
      )}
    </>
  );
}
