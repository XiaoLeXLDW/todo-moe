import React, { useRef } from 'react';
import { KeyboardAvoidingView, Platform, Text, View } from 'react-native';
import { AppPressable } from '@/components/app-pressable';
import { MoeModal, MoeModalContent, MoeModalPresence } from '@/moe/MoeModal';
import { MoeChoiceHighlight } from '@/moe/MoeChoiceHighlight';
import { moeHaptic } from '@/moe/haptics';
import { LayoutList, X, Zap } from 'lucide-react-native';
import { tFallback } from '@mindwtr/core';

import { AIResponseModal } from './ai-response-modal';
import { ToastViewport } from '@/contexts/toast-context';
import { ThemedAlertHost } from '@/components/themed-alert';
import { styles } from './inbox-processing-modal.styles';
import { InboxStepFlow } from './inbox-processing/InboxStepFlow';
import { useInboxProcessingMode } from '@/lib/view-state/inbox-processing-mode';
import { useInboxProcessingController } from './inbox-processing/useInboxProcessingController';
import { useAndroidKeyboardInset } from '../lib/use-android-keyboard-inset';

type InboxProcessingModalProps = {
  visible: boolean;
  onClose: () => void;
};

const IOS_KEYBOARD_FOOTER_OFFSET = 48;

/**
 * Chrome for Inbox processing: progress, Skip, close, and keyboard handling.
 * The decisions themselves live in InboxStepFlow, one question per screen.
 */
export function InboxProcessingModal(props: InboxProcessingModalProps) {
  // Read the preference while idle, before mounting the processor. Never
  // display a guessed decision tree when opening during the initial read.
  const preference = useInboxProcessingMode(props.visible);
  return (
    <MoeModalPresence visible={props.visible} freezeOnExit>
      <InboxProcessingSession {...props} preference={preference} />
    </MoeModalPresence>
  );
}

function InboxProcessingSession({ visible, onClose, preference }: InboxProcessingModalProps & {
  preference: ReturnType<typeof useInboxProcessingMode>;
}) {
  const [processingMode, setProcessingMode] = preference;
  const controller = useInboxProcessingController({ visible, onClose });
  const {
    aiModal,
    closeAIModal,
    currentTask,
    formatProgressLabel,
    handleClose,
    handleSkipTask,
    headerStyle,
    processedCount,
    t,
    tc,
    totalCount,
  } = controller;
  const androidKeyboardInset = useAndroidKeyboardInset(visible);
  const backAction = useRef<(() => void) | null>(null);

  // The controller's counts both shrink as items leave the Inbox, so the raw
  // pair reads "0/3" then "0/2". Latch the session's starting size and count up
  // against it instead: filed and skipped items are both progress.
  const sessionTotalRef = useRef(0);
  const remaining = totalCount - processedCount;
  if (!visible) sessionTotalRef.current = 0;
  else if (remaining > sessionTotalRef.current) sessionTotalRef.current = remaining;
  const sessionTotal = sessionTotalRef.current;
  const sessionProcessed = Math.max(0, sessionTotal - remaining);

  const progressHeader = (skipAction: React.ReactNode) => (
    <View style={headerStyle}>
      <AppPressable
        style={[styles.headerActionButton, styles.headerActionButtonLeft]}
        onPress={handleClose}
        accessibilityRole="button"
        accessibilityLabel={t('common.close')}
        hitSlop={8}
      >
        <X size={22} color={tc.text} strokeWidth={2} />
      </AppPressable>
      <View style={styles.progressContainer}>
        <Text style={[styles.progressText, { color: tc.secondaryText }]}>
          {formatProgressLabel(sessionProcessed, sessionTotal)}
        </Text>
        <View style={[styles.progressBar, { backgroundColor: tc.border }]}>
          <View
            style={[
              styles.progressFill,
              {
                backgroundColor: tc.tint,
                width: sessionTotal > 0 ? `${(sessionProcessed / sessionTotal) * 100}%` : '0%',
              },
            ]}
          />
        </View>
      </View>
      {skipAction}
    </View>
  );

  const androidKeyboardLift = Platform.OS === 'android' && androidKeyboardInset > 0
    ? { paddingBottom: androidKeyboardInset }
    : null;

  return (
    <>
      <MoeModal
        visible={visible && remaining > 0}
        page
        presentationStyle={Platform.OS === 'ios' ? 'pageSheet' : undefined}
        // A transparent window with an opaque body avoids letterboxing when
        // Android resizes the IME on the OnePlus 13.
        transparent={Platform.OS === 'android'}
        statusBarTranslucent
        navigationBarTranslucent
        allowSwipeDismissal
        onRequestClose={() => (backAction.current ?? handleClose)()}
      >
        <View style={[styles.fullScreenContainer, { backgroundColor: tc.bg }]}>
          <MoeModalContent visible={Boolean(currentTask)}>
          {currentTask && <>
          {progressHeader(
            <AppPressable
              style={[styles.headerActionButton, styles.headerActionButtonRight]}
              onPress={handleSkipTask}
              accessibilityRole="button"
              accessibilityLabel={tFallback(t, 'inbox.skip', 'Skip')}
            >
              <Text style={[styles.skipBtn, { color: tc.tint }]}>
                {tFallback(t, 'inbox.skip', 'Skip')}
              </Text>
            </AppPressable>,
          )}
          {processingMode && <>
          <View style={[styles.modeSwitch, { backgroundColor: tc.inputBg, borderColor: tc.border }]}>
            {(['quick', 'guided'] as const).map((mode) => {
              const selected = mode === processingMode;
              const Icon = mode === 'quick' ? Zap : LayoutList;
              const label = mode === 'quick'
                ? tFallback(t, 'process.modeQuick', 'Quick')
                : tFallback(t, 'process.modeGuided', 'Guided');
              const color = selected ? tc.onTint : tc.secondaryText;
              return (
                <AppPressable key={mode} scaleOnPress={false} accessibilityRole="button" accessibilityLabel={label}
                  accessibilityState={{ selected }} onPress={() => { moeHaptic('selectionTick'); setProcessingMode(mode); }}
                  style={styles.modeOption}>
                  <MoeChoiceHighlight selected={selected} color={tc.tint} radius={styles.modeOption.borderRadius} />
                  <Icon size={16} color={color} />
                  <Text style={[styles.modeLabel, { color }]}>{label}</Text>
                </AppPressable>
              );
            })}
          </View>

          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            keyboardVerticalOffset={Platform.OS === 'ios' ? IOS_KEYBOARD_FOOTER_OFFSET : 0}
            style={[styles.keyboardAvoidingContainer, androidKeyboardLift]}
          >
            <InboxStepFlow controller={controller} mode={processingMode} backAction={backAction} keyboardInset={androidKeyboardInset} />
          </KeyboardAvoidingView>
          </>}
          </>}
          </MoeModalContent>
        </View>
        <ToastViewport />
        {/* The AI failure alert fires while this modal is up (#940). */}
        <ThemedAlertHost />
      </MoeModal>
      <MoeModalPresence>
      {visible && aiModal && (
        <AIResponseModal
          visible={Boolean(aiModal)}
          title={aiModal.title}
          message={aiModal.message}
          actions={aiModal.actions}
          onClose={closeAIModal}
        />
      )}
      </MoeModalPresence>
    </>
  );
}
