/**
 * @deprecated This module is no longer in use. Context processing is handled directly within onMessageWritten.ts.
 */
import { DocumentData } from "firebase-admin/firestore";
import { handleDocument } from "./documentHandler";
import { handleMedia } from "./mediaHandler";
import { handleUrl } from "./urlHandler";

/**
 * Processes a context source and returns its content in a format for the AI.
 * @param sourceData The Firestore document data of the source.
 * @param sourceId The ID of the source document.
 * @returns A promise that resolves to a formatted string or a media part object or an array of media parts.
 */
export async function processContext(sourceData: DocumentData, sourceId: string): Promise<string | { media: { url: string; contentType: string } } | Array<{ media: { url: string; contentType: string } }> | null> {
    const type = sourceData.type;

    switch (type) {
        case 'pdf':
        case 'word':
        case 'text':
        case 'data':
        case 'code':
            return await handleDocument(sourceData, sourceId);

        case 'image':
        case 'audio':
        case 'video':
            return await handleMedia(sourceData);
        
        case 'meeting':
        case 'recording':
            return await handleDocument(sourceData, sourceId);

        case 'youtube':
        case 'url':
            return await handleUrl(sourceData);

        default:
            return null;
    }
}