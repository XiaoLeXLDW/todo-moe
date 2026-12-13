import React from 'react';
import { Image, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { AppPressable } from '../app-pressable';
import { MoeModal, MoeModalPanel } from '@/moe/MoeModal';

import { translateWithFallback, type Attachment } from '@mindwtr/core';

import { styles } from './task-edit-modal.styles';
import { logTaskError } from './task-edit-modal.utils';
import { shareFileWithFeedback } from '../../lib/share-file-with-feedback';

type ThemeColors = {
    cardBg: string;
    border: string;
    text: string;
    secondaryText: string;
    inputBg: string;
    tint: string;
    danger: string;
};

type Translator = (key: string) => string;

type TaskEditLinkModalProps = {
    visible: boolean;
    t: Translator;
    tc: ThemeColors;
    title: string;
    linkInput: string;
    linkInputTouched: boolean;
    onChangeLinkInput: (value: string) => void;
    onBlurLinkInput: () => void;
    onClose: () => void;
    onSave: () => void;
};

export const TaskEditLinkModal = ({
    visible,
    t,
    tc,
    title,
    linkInput,
    linkInputTouched,
    onChangeLinkInput,
    onBlurLinkInput,
    onClose,
    onSave,
}: TaskEditLinkModalProps) => (
    <MoeModal
        visible={visible}
        transparent
        onRequestClose={onClose}
    >
        <View style={styles.overlay}>
            <MoeModalPanel style={[styles.modalCard, { backgroundColor: tc.cardBg, borderColor: tc.border }]}>
                <Text style={[styles.modalTitle, { color: tc.text }]}>{title}</Text>
                <TextInput
                    value={linkInput}
                    onChangeText={onChangeLinkInput}
                    onBlur={onBlurLinkInput}
                    placeholder={t('attachments.linkPlaceholder')}
                    placeholderTextColor={tc.secondaryText}
                    style={[styles.modalInput, { backgroundColor: tc.inputBg, borderColor: tc.border, color: tc.text }]}
                    autoCapitalize="none"
                    autoCorrect={false}
                    returnKeyType="done"
                    accessibilityLabel={t('attachments.addLink')}
                    accessibilityHint={t('attachments.linkInputHint')}
                />
                <Text style={[styles.modalLabel, { color: tc.secondaryText, marginTop: 8 }]}>
                    {t('attachments.linkInputHint')}
                </Text>
                {linkInputTouched && !linkInput.trim() && (
                    <Text style={[styles.validationText, { color: tc.danger }]}>
                        Link is required.
                    </Text>
                )}
                <View style={styles.modalButtons}>
                    <AppPressable
                        onPress={onClose}
                        style={styles.modalButton}
                    >
                        <Text style={[styles.modalButtonText, { color: tc.secondaryText }]}>{t('common.cancel')}</Text>
                    </AppPressable>
                    <AppPressable
                        onPress={onSave}
                        style={[styles.modalButton, !linkInput.trim() && styles.modalButtonDisabled]}
                    >
                        <Text style={[styles.modalButtonText, { color: tc.tint }]}>{t('common.save')}</Text>
                    </AppPressable>
                </View>
            </MoeModalPanel>
        </View>
    </MoeModal>
);

type TaskEditWaitingAssignmentModalProps = {
    visible: boolean;
    t: Translator;
    tc: ThemeColors;
    value: string;
    suggestions?: string[];
    onChangeValue: (value: string) => void;
    onClose: () => void;
    onDismiss: () => void;
    onSave: () => void;
};

export const TaskEditWaitingAssignmentModal = ({
    visible,
    t,
    tc,
    value,
    suggestions = [],
    onChangeValue,
    onClose,
    onDismiss,
    onSave,
}: TaskEditWaitingAssignmentModalProps) => {
    const title = translateWithFallback(t, 'process.waitingFor', 'Who/what are you waiting for?');
    const description = translateWithFallback(
        t,
        'process.waitingForDesc',
        "Add a note to remember what you're waiting on",
    );
    const placeholder = translateWithFallback(
        t,
        'taskEdit.assignedToPlaceholder',
        'Who is this waiting for?',
    );

    return (
        <MoeModal
            visible={visible}
            transparent
            onRequestClose={onDismiss}
        >
            <Pressable unstable_pressDelay={0} style={styles.overlay} onPress={onDismiss}>
                <MoeModalPanel pressable
                    style={[styles.modalCard, { backgroundColor: tc.cardBg, borderColor: tc.border, maxHeight: '100%' }]}
                    onPress={(event) => event.stopPropagation()}
                >
                    <ScrollView keyboardShouldPersistTaps="handled" style={{ flexGrow: 0 }}>
                    <Text style={[styles.modalTitle, { color: tc.text }]}>{title}</Text>
                    <Text style={[styles.modalLabel, { color: tc.secondaryText }]}>{description}</Text>
                    <TextInput
                        value={value}
                        onChangeText={onChangeValue}
                        placeholder={placeholder}
                        placeholderTextColor={tc.secondaryText}
                        style={[styles.modalInput, { backgroundColor: tc.inputBg, borderColor: tc.border, color: tc.text }]}
                        autoCapitalize="words"
                        returnKeyType="done"
                        accessibilityLabel={title}
                        accessibilityHint={description}
                        onSubmitEditing={onSave}
                    />
                    {suggestions.length > 0 && (
                        <View style={[styles.tokenSuggestionsMenu, { backgroundColor: tc.cardBg, borderColor: tc.border }]}>
                            {suggestions.map((name, index) => (
                                <AppPressable
                                    key={name}
                                    pressShape="bleed"
                                    style={[
                                        styles.tokenSuggestionItem,
                                        index === suggestions.length - 1 ? styles.tokenSuggestionItemLast : null,
                                    ]}
                                    onPress={() => onChangeValue(name)}
                                >
                                    <Text style={[styles.tokenSuggestionText, { color: tc.text }]}>{name}</Text>
                                </AppPressable>
                            ))}
                        </View>
                    )}
                    <View style={styles.modalButtons}>
                        <AppPressable onPress={onClose} style={styles.modalButton}>
                            <Text style={[styles.modalButtonText, { color: tc.secondaryText }]}>{t('common.cancel')}</Text>
                        </AppPressable>
                        <AppPressable onPress={onSave} style={styles.modalButton}>
                            <Text style={[styles.modalButtonText, { color: tc.tint }]}>{t('common.save')}</Text>
                        </AppPressable>
                    </View>
                    </ScrollView>
                </MoeModalPanel>
            </Pressable>
        </MoeModal>
    );
};

type AudioStatusLike = {
    isLoaded?: boolean;
    playing?: boolean;
    currentTime?: number;
    duration?: number;
} | null | undefined;

const formatAudioTimestamp = (millis?: number): string => {
    if (!millis || millis < 0) return '0:00';
    const totalSeconds = Math.floor(millis / 1000);
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${minutes}:${String(seconds).padStart(2, '0')}`;
};

type TaskEditAudioModalProps = {
    visible: boolean;
    t: Translator;
    tc: ThemeColors;
    audioTitle?: string;
    audioStatus?: AudioStatusLike;
    audioLoading: boolean;
    audioTranscribing: boolean;
    audioTranscriptionError?: string | null;
    onTogglePlayback: () => void;
    onRetryTranscription: () => void;
    onClose: () => void;
};

export const TaskEditAudioModal = ({
    visible,
    t,
    tc,
    audioTitle,
    audioStatus,
    audioLoading,
    audioTranscribing,
    audioTranscriptionError,
    onTogglePlayback,
    onRetryTranscription,
    onClose,
}: TaskEditAudioModalProps) => {
    const resolveText = (key: string, fallback: string) => translateWithFallback(t, key, fallback);

    return (
        <MoeModal
            visible={visible}
            transparent
            onRequestClose={onClose}
        >
            <Pressable unstable_pressDelay={0} style={styles.overlay} onPress={onClose}>
                <MoeModalPanel pressable
                    style={[styles.modalCard, { backgroundColor: tc.cardBg, borderColor: tc.border }]}
                    onPress={(event) => event.stopPropagation()}
                >
                    <Text style={[styles.modalTitle, { color: tc.text }]}>
                        {audioTitle || t('quickAdd.audioNoteTitle')}
                    </Text>
                    <Text style={[styles.modalLabel, { color: tc.secondaryText }]}>
                        {audioStatus?.isLoaded
                            ? `${formatAudioTimestamp((audioStatus.currentTime ?? 0) * 1000)} / ${formatAudioTimestamp((audioStatus.duration ?? 0) * 1000)}`
                            : t('audio.loading')}
                    </Text>
                    {audioTranscriptionError ? (
                        <Text style={[styles.validationText, { color: tc.danger }]}>
                            {audioTranscriptionError}
                        </Text>
                    ) : null}
                    <View style={styles.modalButtons}>
                        <AppPressable
                            onPress={onTogglePlayback}
                            disabled={audioLoading || !audioStatus?.isLoaded || audioTranscribing}
                            style={[styles.modalButton, (audioLoading || !audioStatus?.isLoaded || audioTranscribing) && styles.modalButtonDisabled]}
                        >
                            <Text style={[styles.modalButtonText, { color: tc.tint }]}>
                                {audioStatus?.isLoaded && audioStatus.playing ? t('common.pause') : t('common.play')}
                            </Text>
                        </AppPressable>
                        <AppPressable
                            onPress={onRetryTranscription}
                            disabled={audioTranscribing}
                            style={[styles.modalButton, audioTranscribing && styles.modalButtonDisabled]}
                        >
                            <Text style={[styles.modalButtonText, { color: tc.tint }]}>
                                {audioTranscribing
                                    ? resolveText('attachments.transcribing', 'Transcribing...')
                                    : resolveText('attachments.retryTranscription', 'Re-transcribe')}
                            </Text>
                        </AppPressable>
                        <AppPressable onPress={onClose} style={styles.modalButton}>
                            <Text style={[styles.modalButtonText, { color: tc.secondaryText }]}>{t('common.close')}</Text>
                        </AppPressable>
                    </View>
                </MoeModalPanel>
            </Pressable>
        </MoeModal>
    );
};

type TaskEditImagePreviewModalProps = {
    visible: boolean;
    t: Translator;
    tc: ThemeColors;
    imagePreviewAttachment: Attachment | null;
    onClose: () => void;
};

export const TaskEditImagePreviewModal = ({
    visible,
    t,
    tc,
    imagePreviewAttachment,
    onClose,
}: TaskEditImagePreviewModalProps) => (
    <MoeModal
        visible={visible}
        transparent
        onRequestClose={onClose}
    >
        <Pressable unstable_pressDelay={0} style={styles.previewOverlay} onPress={onClose}>
            <MoeModalPanel pressable
                style={[styles.previewCard, { backgroundColor: tc.cardBg, borderColor: tc.border }]}
                onPress={(event) => event.stopPropagation()}
            >
                <View style={[styles.previewHeader, { borderBottomColor: tc.border }]}>
                    <Text
                        numberOfLines={1}
                        style={[styles.previewTitle, { color: tc.text }]}
                    >
                        {imagePreviewAttachment?.title || t('attachments.title')}
                    </Text>
                    {imagePreviewAttachment?.uri ? (
                        <AppPressable
                            onPress={() => {
                                // The OS handler (gallery, photo viewer) zooms; the
                                // in-app preview deliberately stays simple (#1026).
                                void shareFileWithFeedback(imagePreviewAttachment.uri, t, (error) =>
                                    logTaskError('Failed to share attachment', error));
                            }}
                            style={styles.modalButton}
                        >
                            <Text style={[styles.modalButtonText, { color: tc.tint }]}>{t('common.share')}</Text>
                        </AppPressable>
                    ) : null}
                    <AppPressable onPress={onClose} style={styles.modalButton}>
                        <Text style={[styles.modalButtonText, { color: tc.secondaryText }]}>{t('common.close')}</Text>
                    </AppPressable>
                </View>
                {imagePreviewAttachment?.uri ? (
                    <Image
                        source={{ uri: imagePreviewAttachment.uri }}
                        style={styles.previewImage}
                        resizeMode="contain"
                    />
                ) : (
                    <Text style={[styles.modalLabel, { color: tc.secondaryText }]}>{t('attachments.missing')}</Text>
                )}
            </MoeModalPanel>
        </Pressable>
    </MoeModal>
);
