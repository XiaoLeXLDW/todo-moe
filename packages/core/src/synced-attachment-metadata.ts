import type { Attachment } from './types';

const deviceFields = ['localStatus', 'contentMtimeMs', 'contentSize', 'pendingContentUpload'] as const;

/** A file's device path and transfer state do not change its synced metadata. */
export function syncedAttachmentMetadata(attachment: Attachment): Attachment {
    if (attachment.kind !== 'file') return attachment;
    if (attachment.uri === '' && !deviceFields.some((field) => Object.prototype.hasOwnProperty.call(attachment, field))) return attachment;
    const {
        localStatus: _localStatus,
        contentMtimeMs: _contentMtimeMs,
        contentSize: _contentSize,
        pendingContentUpload: _pendingContentUpload,
        ...synced
    } = attachment;
    return { ...synced, uri: '' };
}
