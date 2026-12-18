import { MOE_VISUAL } from '@/moe/visual-system';
import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { MoeModal, MoeModalPanel, MoeModalPresence } from '@/moe/MoeModal';
import { MoreHorizontal, X } from 'lucide-react-native';

import { AppPressable } from '../app-pressable';

import { useLanguage } from '../../contexts/language-context';
import { useThemeColors } from '../../hooks/use-theme-colors';

type TaskEditHeaderProps = {
  onDone: () => void;
  onClose: () => void;
  onShare: () => void;
  onDuplicate: () => void;
  onPromoteToProject?: () => void;
  onCancelTask?: () => void;
  cancelTaskLabel?: string;
  onDelete: () => void;
  onConvertToReference?: () => void;
  showConvertToReference?: boolean;
  onConvertToSection?: () => void;
  showConvertToSection?: boolean;
  readOnly?: boolean;
};

export function TaskEditHeader({
  onDone,
  onClose,
  onShare,
  onDuplicate,
  onPromoteToProject,
  onCancelTask,
  cancelTaskLabel,
  onDelete,
  onConvertToReference,
  showConvertToReference = false,
  onConvertToSection,
  showConvertToSection = false,
  readOnly = false,
}: TaskEditHeaderProps) {
  const { t } = useLanguage();
  const tc = useThemeColors();
  const [menuVisible, setMenuVisible] = useState(false);
  const createProjectFromTaskLabel = t('task.createProjectFromTask');
  const moreLabel = t('common.more');
  const closeLabel = t('common.close');
  // "Save", not "Done": the button commits the draft, and "Done" reads as the
  // task status one line below it.
  const doneLabel = readOnly ? closeLabel : t('common.save');

  return (
    <>
      <View style={[styles.header, { backgroundColor: tc.cardBg, borderBottomColor: tc.border }]}>
        <View style={[styles.headerSide, styles.headerLeft]}>
          {!readOnly ? (
            <View style={styles.headerLeftActions}>
              {/* Exit controls release on the UI thread. A short tap can deliver
                  Pressability's onPressOut in the middle of the page slide. */}
              <AppPressable
                style={[styles.headerActionTouchable, styles.closeAction]}
                onPress={onClose}
                accessibilityRole="button"
                accessibilityLabel={closeLabel}
              >
                <X size={22} strokeWidth={2.25} color={tc.tint} accessible={false} />
              </AppPressable>
              <AppPressable
                scaleOnPress={false}
                style={styles.headerActionTouchable}
                onPress={() => setMenuVisible(true)}
                accessibilityRole="button"
                accessibilityLabel={moreLabel}
                accessibilityState={{ expanded: menuVisible }}
              >
                <MoreHorizontal size={24} strokeWidth={2.25} color={tc.tint} accessible={false} />
              </AppPressable>
            </View>
          ) : null}
        </View>
        <View style={[styles.headerSide, styles.headerRight]}>
          <AppPressable
            style={[styles.headerActionTouchable, styles.headerActionRight]}
            onPress={onDone}
            accessibilityRole="button"
            accessibilityLabel={doneLabel}
          >
            <Text style={[styles.headerBtn, { color: tc.tint }]}>{doneLabel}</Text>
          </AppPressable>
        </View>
      </View>

      <MoeModalPresence>
      {!readOnly && menuVisible ? (
        <MoeModal
          visible
          transparent
          onRequestClose={() => setMenuVisible(false)}
        >
          <View style={styles.menuOverlay}>
            <Pressable unstable_pressDelay={0}
              style={styles.menuBackdrop}
              onPress={() => setMenuVisible(false)}
              accessibilityRole="button"
              accessibilityLabel={closeLabel}
            />
            <MoeModalPanel
              style={[styles.menuCard, { backgroundColor: tc.cardBg, borderColor: tc.border }]}
              accessibilityViewIsModal
            >
              <AppPressable
                pressShape="bleed"
                style={styles.menuItem}
                accessibilityRole="button"
                accessibilityLabel={t('common.share')}
                onPress={() => {
                  setMenuVisible(false);
                  onShare();
                }}
              >
                <Text style={[styles.menuItemText, { color: tc.text }]}>{t('common.share')}</Text>
              </AppPressable>
              <AppPressable
                pressShape="bleed"
                style={styles.menuItem}
                accessibilityRole="button"
                accessibilityLabel={t('taskEdit.duplicateTask')}
                onPress={() => {
                  setMenuVisible(false);
                  onDuplicate();
                }}
              >
                <Text style={[styles.menuItemText, { color: tc.text }]}>{t('taskEdit.duplicateTask')}</Text>
              </AppPressable>
              {onPromoteToProject && (
                <AppPressable
                  pressShape="bleed"
                  style={styles.menuItem}
                  accessibilityRole="button"
                  accessibilityLabel={createProjectFromTaskLabel}
                  onPress={() => {
                    setMenuVisible(false);
                    onPromoteToProject();
                  }}
                >
                  <Text style={[styles.menuItemText, { color: tc.text }]}>{createProjectFromTaskLabel}</Text>
                </AppPressable>
              )}
              {showConvertToReference && onConvertToReference && (
                <AppPressable
                  pressShape="bleed"
                  style={styles.menuItem}
                  accessibilityRole="button"
                  accessibilityLabel={t('task.convertToReference')}
                  onPress={() => {
                    setMenuVisible(false);
                    onConvertToReference();
                  }}
                >
                  <Text style={[styles.menuItemText, { color: tc.text }]}>{t('task.convertToReference')}</Text>
                </AppPressable>
              )}
              {showConvertToSection && onConvertToSection && (
                <AppPressable
                  pressShape="bleed"
                  style={styles.menuItem}
                  accessibilityRole="button"
                  accessibilityLabel={t('task.convertToSection')}
                  onPress={() => {
                    setMenuVisible(false);
                    onConvertToSection();
                  }}
                >
                  <Text style={[styles.menuItemText, { color: tc.text }]}>{t('task.convertToSection')}</Text>
                </AppPressable>
              )}
              {onCancelTask && cancelTaskLabel ? (
                <AppPressable
                  pressShape="bleed"
                  style={styles.menuItem}
                  accessibilityRole="button"
                  accessibilityLabel={cancelTaskLabel}
                  onPress={() => {
                    setMenuVisible(false);
                    onCancelTask();
                  }}
                >
                  <Text style={[styles.menuItemText, { color: tc.danger }]}>{cancelTaskLabel}</Text>
                </AppPressable>
              ) : null}
              <AppPressable
                pressShape="bleed"
                style={styles.menuItem}
                accessibilityRole="button"
                accessibilityLabel={t('common.delete')}
                onPress={() => {
                  setMenuVisible(false);
                  onDelete();
                }}
              >
                <Text style={[styles.menuItemText, { color: tc.danger }]}>{t('common.delete')}</Text>
              </AppPressable>
            </MoeModalPanel>
          </View>
        </MoeModal>
      ) : null}
      </MoeModalPresence>
    </>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    minHeight: 60,
  },
  headerBtn: {
    fontSize: 18,
    fontWeight: '700',
  },
  headerSide: {
    minWidth: 72,
  },
  headerLeft: {
    alignItems: 'flex-start',
  },
  headerLeftActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 1,
  },
  closeAction: {
    marginLeft: -10,
  },
  headerRight: {
    alignItems: 'flex-end',
  },
  headerActionTouchable: {
    borderRadius: MOE_VISUAL.pillRadius,
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerActionRight: {
    paddingHorizontal: 10,
    marginRight: -10,
  },
  menuOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  menuBackdrop: {
    ...StyleSheet.absoluteFillObject,
  },
  menuCard: {
    width: 220,
    borderRadius: MOE_VISUAL.cardRadius,
    borderWidth: 1,
    paddingVertical: 8,
    overflow: 'hidden',
  },
  menuItem: {
    width: '100%',
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  menuItemText: {
    fontSize: 14,
    fontWeight: '600',
  },
});
