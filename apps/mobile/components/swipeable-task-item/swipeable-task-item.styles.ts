import { StyleSheet } from 'react-native';
import { MOE_VISUAL } from '@/moe/visual-system';

export const styles = StyleSheet.create({
    taskItem: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 12,
        paddingHorizontal: 16,
        borderRadius: MOE_VISUAL.cardRadius,
        borderWidth: 1,
        marginBottom: 6,
        position: 'relative',
    },
    completionMeasureSurface: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        height: 72,
    },
    listParentCompletionControl: {
        // An expanded checklist makes the card much taller. Keep the parent
        // control beside the title instead of vertically centering it among
        // child steps, so the stable completion snapshot can measure it too.
        alignSelf: 'flex-start',
    },
    priorityStrip: {
        position: 'absolute',
        insetInlineStart: 6,
        top: 8,
        bottom: 8,
        width: 3,
        borderRadius: 2,
    },
    hiddenControl: { opacity: 0 },
    titleRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        minWidth: 0,
    },
    taskContent: {
        flex: 1,
        minWidth: 0,
    },
    taskTitle: {
        flex: 1,
        minWidth: 0,
        fontSize: 16,
        fontWeight: '500',
        lineHeight: 23,
    },
    taskTitleFlex: {
        flex: 1,
    },
    focusButton: {
        width: 44,
        height: 44,
        borderRadius: 22,
        justifyContent: 'center',
        alignItems: 'center',
    },
    focusButtonDisabled: {
        opacity: 0.35,
    },
    taskDescription: {
        fontSize: 12,
        marginTop: 2,
    },
    inlineMeta: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        columnGap: 10,
        rowGap: 4,
        marginTop: 2,
    },
    inlineMetaItem: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        maxWidth: '100%',
    },
    inlineMetaButton: {
        maxWidth: '100%',
    },
    metaText: {
        flexShrink: 1,
        fontSize: 12,
        fontWeight: '500',
        lineHeight: 16,
        minWidth: 0,
    },
    dueText: {
        fontWeight: '600',
    },
    projectDot: {
        width: 6,
        height: 6,
        borderRadius: 3,
    },
    staleRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        marginTop: 4,
    },
    staleText: {
        fontSize: 11,
    },
    checklistItems: {
        marginTop: 8,
        paddingTop: 6,
        borderTopWidth: StyleSheet.hairlineWidth,
        gap: 1,
    },
    checklistEditButton: {
        alignSelf: 'flex-start',
        minHeight: 40,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 7,
        paddingHorizontal: 10,
        marginTop: 2,
        borderRadius: MOE_VISUAL.pillRadius,
    },
    checklistEditText: {
        fontSize: 12,
        fontWeight: '700',
    },
    statusBadge: {
        minHeight: 44,
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderRadius: MOE_VISUAL.pillRadius,
        marginLeft: 12,
        alignItems: 'center',
        justifyContent: 'center',
    },
    statusText: {
        fontSize: 10,
        fontWeight: '600',
        textTransform: 'capitalize',
    },
    statusIconButton: {
        borderRadius: MOE_VISUAL.pillRadius,
        minWidth: 44,
        minHeight: 44,
        marginLeft: 8,
        alignItems: 'center',
        justifyContent: 'center',
    },
    modalOverlay: {
        flex: 1,
        backgroundColor: 'rgba(0,0,0,0.5)',
        justifyContent: 'center',
        alignItems: 'center',
        padding: 20,
    },
    menuTitle: {
        fontSize: 18,
        fontWeight: '600',
        marginBottom: 16,
        textAlign: 'center',
    },
    nextActionContainer: {
        width: '100%',
        maxWidth: 360,
        maxHeight: '86%',
        borderRadius: MOE_VISUAL.panelRadius,
        borderWidth: StyleSheet.hairlineWidth,
        padding: 20,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.25,
        shadowRadius: 3.84,
        elevation: 5,
    },
    nextActionDescription: {
        fontSize: 13,
        lineHeight: 18,
        marginBottom: 16,
        textAlign: 'center',
    },
    nextActionSection: {
        gap: 8,
        marginBottom: 16,
    },
    nextActionSectionLabel: {
        fontSize: 12,
        fontWeight: '700',
        textTransform: 'uppercase',
    },
    nextActionCandidateList: {
        maxHeight: 180,
    },
    nextActionCandidate: {
        borderWidth: 1,
        borderRadius: MOE_VISUAL.controlRadius,
        paddingHorizontal: 12,
        paddingVertical: 10,
        marginBottom: 8,
    },
    nextActionCandidateTitle: {
        fontSize: 14,
        fontWeight: '600',
        lineHeight: 19,
    },
    nextActionCandidateMeta: {
        fontSize: 12,
        marginTop: 2,
        textTransform: 'capitalize',
    },
    nextActionInput: {
        minHeight: 44,
        borderWidth: 1,
        borderRadius: MOE_VISUAL.controlRadius,
        paddingHorizontal: 12,
        paddingVertical: 10,
        fontSize: 15,
        fontWeight: '500',
    },
    nextActionActions: {
        flexDirection: 'row',
        // Three buttons don't fit a 375pt screen (or long locales) on one
        // line; without wrap the primary button renders past the card edge.
        flexWrap: 'wrap',
        gap: 10,
        justifyContent: 'flex-end',
    },
    nextActionSecondaryButton: {
        minHeight: 44,
        paddingHorizontal: 16,
        borderRadius: MOE_VISUAL.controlRadius,
        borderWidth: 1,
        alignItems: 'center',
        justifyContent: 'center',
    },
    nextActionCompleteButton: {
        // Secondary "escape hatch" pushed to the left, away from Skip/Add.
        marginRight: 'auto',
        minHeight: 44,
        paddingHorizontal: 10,
        borderRadius: MOE_VISUAL.pillRadius,
        alignItems: 'center',
        justifyContent: 'center',
    },
    nextActionPrimaryButton: {
        minHeight: 44,
        paddingHorizontal: 16,
        borderRadius: MOE_VISUAL.controlRadius,
        alignItems: 'center',
        justifyContent: 'center',
    },
    nextActionSecondaryText: {
        fontSize: 14,
        fontWeight: '700',
    },
    nextActionPrimaryText: {
        fontSize: 14,
        fontWeight: '700',
    },
});
