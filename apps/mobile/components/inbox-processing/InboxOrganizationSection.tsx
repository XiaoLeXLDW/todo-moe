import React from 'react';
import { Text, TextInput, View } from 'react-native';
import { AppPressable } from '@/components/app-pressable';
import { MoeChoiceHighlight } from '@/moe/MoeChoiceHighlight';

import { styles } from '../inbox-processing-modal.styles';
import { formatTimeEstimateChipLabel } from '../time-estimate-filter-utils';
import { InboxSuggestionList } from './InboxSuggestionList';
import { PriorityFlag } from '@/components/priority-flag';
import type { ThemeColors } from '@/hooks/use-theme-colors';
import type { TaskPriority, TaskEnergyLevel, TimeEstimate } from '@mindwtr/core';

type Props = {
  t: (key: string) => string;
  tc: ThemeColors;
  show: boolean;
  showPriorityField: boolean;
  selectedPriority: TaskPriority | undefined;
  setSelectedPriority: (v: TaskPriority | undefined) => void;
  showEnergyLevelField: boolean;
  selectedEnergyLevel: TaskEnergyLevel | undefined;
  setSelectedEnergyLevel: (v: TaskEnergyLevel | undefined) => void;
  showTimeEstimateField: boolean;
  selectedTimeEstimate: TimeEstimate | undefined;
  setSelectedTimeEstimate: (v: TimeEstimate | undefined) => void;
  showAssignedToField: boolean;
  selectedAssignedTo: string;
  setSelectedAssignedTo: (v: string) => void;
  assignedToSuggestions: string[];
  PRIORITY_OPTIONS: TaskPriority[];
  ENERGY_LEVEL_OPTIONS: TaskEnergyLevel[];
  timeEstimateOptions: TimeEstimate[];
};

export function InboxOrganizationSection({
  t,
  tc,
  show,
  showPriorityField,
  selectedPriority,
  setSelectedPriority,
  showEnergyLevelField,
  selectedEnergyLevel,
  setSelectedEnergyLevel,
  showTimeEstimateField,
  selectedTimeEstimate,
  setSelectedTimeEstimate,
  showAssignedToField,
  selectedAssignedTo,
  setSelectedAssignedTo,
  assignedToSuggestions,
  PRIORITY_OPTIONS,
  ENERGY_LEVEL_OPTIONS,
  timeEstimateOptions,
}: Props) {
  if (!show) return null;

  return (
    <View style={[styles.singleSection, { borderBottomColor: tc.border }]}>
      <Text style={[styles.stepQuestion, { color: tc.text }]}>
        {t('taskEdit.organization')}
      </Text>
      {showPriorityField && (
        <View style={styles.prioritySection}>
          <Text style={[styles.tokenSectionTitle, { color: tc.secondaryText }]}>{t('taskEdit.priorityLabel')}</Text>
          <View style={styles.tokenChipWrap}>
            {PRIORITY_OPTIONS.map((priority) => {
              const isSelected = selectedPriority === priority;
              return (
                <AppPressable
                  key={priority}
                  style={[
                    styles.priorityChip,
                    {
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 6,
                      borderColor: isSelected ? tc.tint : tc.border,
                      backgroundColor: tc.filterBg,
                    },
                  ]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                  onPress={() => setSelectedPriority(isSelected ? undefined : priority)}
                >
                  <MoeChoiceHighlight selected={isSelected} color={tc.tint} radius={styles.priorityChip.borderRadius} />
                  <PriorityFlag priority={priority} />
                  <Text style={[styles.priorityChipText, { color: isSelected ? tc.onTint : tc.text }]}>
                    {t(`priority.${priority}`)}
                  </Text>
                </AppPressable>
              );
            })}
          </View>
        </View>
      )}
      {showEnergyLevelField && (
        <View style={styles.prioritySection}>
          <Text style={[styles.tokenSectionTitle, { color: tc.secondaryText }]}>{t('taskEdit.energyLevel')}</Text>
          <View style={styles.tokenChipWrap}>
            <AppPressable
              style={[
                styles.priorityChip,
                {
                  borderColor: !selectedEnergyLevel ? tc.tint : tc.border,
                  backgroundColor: tc.filterBg,
                },
              ]}
              accessibilityRole="button"
              accessibilityState={{ selected: !selectedEnergyLevel }}
              onPress={() => setSelectedEnergyLevel(undefined)}
            >
              <MoeChoiceHighlight selected={!selectedEnergyLevel} color={tc.tint} radius={styles.priorityChip.borderRadius} />
              <Text style={[styles.priorityChipText, { color: !selectedEnergyLevel ? tc.onTint : tc.text }]}>
                {t('common.none')}
              </Text>
            </AppPressable>
            {ENERGY_LEVEL_OPTIONS.map((energyLevel) => {
              const isSelected = selectedEnergyLevel === energyLevel;
              return (
                <AppPressable
                  key={energyLevel}
                  style={[
                    styles.priorityChip,
                    {
                      borderColor: isSelected ? tc.tint : tc.border,
                      backgroundColor: tc.filterBg,
                    },
                  ]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                  onPress={() => setSelectedEnergyLevel(isSelected ? undefined : energyLevel)}
                >
                  <MoeChoiceHighlight selected={isSelected} color={tc.tint} radius={styles.priorityChip.borderRadius} />
                  <Text style={[styles.priorityChipText, { color: isSelected ? tc.onTint : tc.text }]}>
                    {t(`energyLevel.${energyLevel}`)}
                  </Text>
                </AppPressable>
              );
            })}
          </View>
        </View>
      )}
      {showTimeEstimateField && (
        <View style={styles.prioritySection}>
          <Text style={[styles.tokenSectionTitle, { color: tc.secondaryText }]}>{t('taskEdit.timeEstimateLabel')}</Text>
          <View style={styles.tokenChipWrap}>
            <AppPressable
              style={[
                styles.priorityChip,
                {
                  borderColor: !selectedTimeEstimate ? tc.tint : tc.border,
                  backgroundColor: tc.filterBg,
                },
              ]}
              accessibilityRole="button"
              accessibilityState={{ selected: !selectedTimeEstimate }}
              onPress={() => setSelectedTimeEstimate(undefined)}
            >
              <MoeChoiceHighlight selected={!selectedTimeEstimate} color={tc.tint} radius={styles.priorityChip.borderRadius} />
              <Text style={[styles.priorityChipText, { color: !selectedTimeEstimate ? tc.onTint : tc.text }]}>
                {t('common.none')}
              </Text>
            </AppPressable>
            {timeEstimateOptions.map((estimate) => {
              const isSelected = selectedTimeEstimate === estimate;
              return (
                <AppPressable
                  key={estimate}
                  style={[
                    styles.priorityChip,
                    {
                      borderColor: isSelected ? tc.tint : tc.border,
                      backgroundColor: tc.filterBg,
                    },
                  ]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                  onPress={() => setSelectedTimeEstimate(isSelected ? undefined : estimate)}
                >
                  <MoeChoiceHighlight selected={isSelected} color={tc.tint} radius={styles.priorityChip.borderRadius} />
                  <Text style={[styles.priorityChipText, { color: isSelected ? tc.onTint : tc.text }]}>
                    {formatTimeEstimateChipLabel(estimate)}
                  </Text>
                </AppPressable>
              );
            })}
          </View>
        </View>
      )}
      {showAssignedToField && (
        <View style={styles.prioritySection}>
          <Text style={[styles.tokenSectionTitle, { color: tc.secondaryText }]}>{t('taskEdit.assignedTo')}</Text>
          <TextInput
            style={[styles.waitingInput, { borderColor: tc.border, color: tc.text }]}
            placeholder={t('taskEdit.assignedToPlaceholder')}
            placeholderTextColor={tc.secondaryText}
            value={selectedAssignedTo}
            onChangeText={setSelectedAssignedTo}
          />
          <InboxSuggestionList suggestions={assignedToSuggestions} onSelect={setSelectedAssignedTo} tc={tc} />
        </View>
      )}
    </View>
  );
}
