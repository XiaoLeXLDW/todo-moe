import { MOE_VISUAL } from '@/moe/visual-system';
import React from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { AlertTriangle } from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTaskStore, type PersistenceFailure, type RecoveryConflictDraft } from '@mindwtr/core';

import { useLanguage } from '@/contexts/language-context';
import { useThemeColors } from '@/hooks/use-theme-colors';

type PersistenceFailureBannerViewProps = {
  failure: PersistenceFailure | null;
  conflict?: RecoveryConflictDraft;
  onRetry: () => void;
  onDismissConflict?: () => void;
};

export function PersistenceFailureBannerView({ failure, conflict, onRetry, onDismissConflict }: PersistenceFailureBannerViewProps) {
  const { t } = useLanguage();
  const tc = useThemeColors();
  const draft = failure ? undefined : conflict;
  if (!failure && !draft) return null;
  const retrying = failure?.retrying === true;

  return (
    <SafeAreaView pointerEvents="box-none" edges={['top']} style={styles.host}>
      <View
        accessibilityLiveRegion="assertive"
        accessibilityRole="alert"
        style={[styles.banner, { backgroundColor: tc.cardBg, borderColor: tc.danger }]}
      >
        <AlertTriangle color={tc.danger} size={20} strokeWidth={2.2} />
        <Text selectable={Boolean(draft)} style={[styles.message, { color: tc.text }]}>
          {t(draft ? 'storage.editConflict' : 'persistence.failureMessage')}
          {draft?.title && '\n'}{draft?.title}
          {draft?.description && '\n'}{draft?.description}
        </Text>
        <TouchableOpacity delayPressIn={0}
          accessibilityRole="button"
          accessibilityState={{ busy: retrying, disabled: retrying }}
          activeOpacity={0.82}
          disabled={retrying}
          onPress={draft ? onDismissConflict : onRetry}
          style={[styles.retryButton, { backgroundColor: tc.tint }, retrying ? styles.disabled : null]}
        >
          {retrying ? <ActivityIndicator color={tc.onTint} size="small" /> : null}
          <Text style={[styles.retryText, { color: tc.onTint }]}>
            {draft ? t('common.dismiss') : t(retrying ? 'persistence.retrying' : 'errorBoundary.retry')}
          </Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

export function PersistenceFailureBanner() {
  const failure = useTaskStore((state) => state.persistenceFailure);
  const conflict = useTaskStore((state) => state.recoveryConflictDrafts[0]);
  const retryPersistence = useTaskStore((state) => state.retryPersistence);

  return (
    <PersistenceFailureBannerView
      failure={failure}
      conflict={conflict}
      onRetry={() => { void retryPersistence().catch(() => undefined); }}
      onDismissConflict={() => useTaskStore.setState((state) => ({
        recoveryConflictDrafts: state.recoveryConflictDrafts.filter((draft) => draft !== conflict),
      }))}
    />
  );
}

const styles = StyleSheet.create({
  host: {
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
    zIndex: 100,
  },
  banner: {
    alignItems: 'center',
    borderRadius: MOE_VISUAL.cardRadius,
    borderWidth: 1,
    elevation: 8,
    flexDirection: 'row',
    gap: 10,
    marginHorizontal: 12,
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.18,
    shadowRadius: 8,
  },
  message: {
    flex: 1,
    fontSize: 14,
    lineHeight: 19,
  },
  retryButton: {
    alignItems: 'center',
    borderRadius: MOE_VISUAL.controlRadius,
    flexDirection: 'row',
    gap: 6,
    minHeight: 40,
    paddingHorizontal: 12,
  },
  retryText: {
    fontSize: 14,
    fontWeight: '600',
  },
  disabled: {
    opacity: 0.65,
  },
});
