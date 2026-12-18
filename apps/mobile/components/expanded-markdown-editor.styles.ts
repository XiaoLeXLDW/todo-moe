import { MOE_VISUAL } from '@/moe/visual-system';
import { StyleSheet } from 'react-native';

export const expandedMarkdownEditorStyles = StyleSheet.create({
    container: {
        flex: 1,
    },
    header: {
        position: 'relative',
        minHeight: 56,
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 16,
        paddingVertical: 8,
        borderBottomWidth: StyleSheet.hairlineWidth,
    },
    title: {
        fontSize: 15,
        fontWeight: '600',
        textAlign: 'center',
        paddingHorizontal: 76,
    },
    closeButton: {
        borderRadius: MOE_VISUAL.pillRadius,
        position: 'absolute',
        left: 16,
        top: 6,
        height: 44,
        width: 44,
        alignItems: 'center',
        justifyContent: 'center',
    },
    modeButton: {
        position: 'absolute',
        right: 16,
        top: 8,
        height: 40,
        width: 40,
        borderRadius: MOE_VISUAL.pillRadius,
        borderWidth: 1,
        alignItems: 'center',
        justifyContent: 'center',
    },
    body: {
        flex: 1,
    },
    content: {
        flex: 1,
        padding: 16,
    },
    contentWithToolbar: {
        paddingBottom: 64,
    },
    editorInput: {
        flex: 1,
        borderWidth: 1,
        borderRadius: MOE_VISUAL.fieldRadius,
        padding: 16,
        fontSize: 16,
        lineHeight: 24,
        textAlignVertical: 'top',
    },
    previewScroll: {
        flex: 1,
    },
    previewContent: {
        flexGrow: 1,
        padding: 16,
    },
    previewSurface: {
        flexGrow: 1,
        borderWidth: 1,
        borderRadius: MOE_VISUAL.cardRadius,
        padding: 16,
    },
});
