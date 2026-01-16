import { DocumentData } from "firebase-admin/firestore";
import { getStorageInstance } from "../../utils/firebaseAdmin";

/**
 * Generates a signed URL for a file in Firebase Storage.
 * @param filePath The full path to the file in the storage bucket.
 * @returns A promise that resolves to the signed download URL.
 */
async function getSignedUrl(filePath: string): Promise<string> {
    const bucket = getStorageInstance().bucket();
    const file = bucket.file(filePath);
    const [url] = await file.getSignedUrl({
        action: 'read',
        expires: Date.now() + 15 * 60 * 1000, // 15 minutes
    });
    return url;
}

/**
 * Handles media-based documents (image, audio, video).
 * @param sourceData The Firestore document data of the source.
 * @returns A promise that resolves to a formatted string or a media part object.
 */
export async function handleMedia(sourceData: DocumentData): Promise<string | { media: { url: string; contentType: string } }> {
    const fileType = sourceData.type;
    const storagePath = sourceData.storagePath;

    if (!storagePath) {
        return "";
    }

    if (fileType === 'image') {
        const signedUrl = await getSignedUrl(storagePath);
        // This is a guess, we might need the actual content type from storage metadata
        const contentType = `image/${storagePath.split('.').pop()}`; 
        return { media: { url: signedUrl, contentType } };
    }

    if (fileType === 'audio' || fileType === 'video') {
        if (sourceData.transcription && sourceData.transcription.length > 0) {
            const transcriptionText = sourceData.transcription
                .map((t: { timestamp: string; content: string }) => `[${t.timestamp}] ${t.content}`)
                .join('\n');
            return transcriptionText;
        } else {
            const signedUrl = await getSignedUrl(storagePath);
            // This is a guess, we might need the actual content type from storage metadata
            const contentType = `${fileType}/${storagePath.split('.').pop()}`;
            return { media: { url: signedUrl, contentType } };
        }
    }

    return "";
}
