
import { DocumentData } from "firebase-admin/firestore";
import { getStorageInstance, getFirestoreInstance } from "../../utils/firebaseAdmin";
import mammoth from "mammoth";
import * as logger from "firebase-functions/logger";

async function downloadFile(filePath: string): Promise<Buffer> {
    const bucket = getStorageInstance().bucket();
    const file = bucket.file(filePath);
    const [buffer] = await file.download();
    return buffer;
}

/**
 * Handles text-based documents (pdf, word, text, code, data).
 * It downloads the file from storage, extracts text content, and returns it.
 * @param sourceData The Firestore document data of the source.
 * @param sourceId The ID of the source document.
 * @returns A promise that resolves to the text content of the document or an array of media parts for PDFs.
 */
export async function handleDocument(sourceData: DocumentData, sourceId: string): Promise<string | Array<{ media: { url: string; contentType: string } }>> {
    const filePath = sourceData.storagePath;
    let textContent = "";

    try {
        if (sourceData.type === 'pdf') {
            const db = getFirestoreInstance();
            const bucket = getStorageInstance().bucket();
            const pdfImagesRef = db.collection("PDFImages").doc(sourceId);
            const pdfImagesDoc = await pdfImagesRef.get();

            if (!pdfImagesDoc.exists) {
                logger.error(`PDFImages document not found for source ${sourceId}`);
                return "Error: Could not find the pages for this PDF.";
            }

            const pdfImageData = pdfImagesDoc.data();
            if (!pdfImageData) {
                return "Error: PDF image data is empty.";
            }

            const images = pdfImageData.images || [];
            const expiresAt = pdfImageData.expiresAt.toDate();
            const now = new Date();

            if (now >= expiresAt) {
                logger.info(`Signed URLs for PDF source ${sourceId} have expired. Refreshing...`);
                const newExpires = new Date();
                newExpires.setDate(newExpires.getDate() + 7);
                const refreshedImages = [];
                const mediaParts: Array<{ media: { url: string; contentType: string } }> = [];

                for (const image of images) {
                    const file = bucket.file(image.storagePath);
                    const [newSignedUrl] = await file.getSignedUrl({
                        action: 'read',
                        expires: newExpires,
                    });
                    refreshedImages.push({ ...image, signedUrl: newSignedUrl });
                    mediaParts.push({ media: { url: newSignedUrl, contentType: 'image/jpeg' } });
                }

                await pdfImagesRef.update({ images: refreshedImages, expiresAt: newExpires });
                logger.info(`Refreshed signed URLs for PDF source ${sourceId}`);
                return mediaParts;
            }

            // If not expired, just return the existing URLs
            return images.map((img: any) => ({ media: { url: img.signedUrl, contentType: 'image/jpeg' } }));
        }

        // For meetings and recordings, the content is the transcription stored in Firestore.
        if (sourceData.type === 'meeting' || sourceData.type === 'recording') {
            if (sourceData.transcription && Array.isArray(sourceData.transcription)) {
                textContent = sourceData.transcription.map((t: any) => `[${t.timestamp}] ${t.content}`).join('\n');
            }
        } else if (filePath) { // For other document types, download and parse from Storage.
            const fileBuffer = await downloadFile(filePath);
            switch (sourceData.type) {
                case 'word':
                    const { value } = await mammoth.extractRawText({ buffer: fileBuffer });
                    textContent = value;
                    break;
                case 'text':
                case 'data':
                case 'code':
                    textContent = fileBuffer.toString("utf-8");
                    break;
            }
        }
    } catch (error) {
        logger.error(`Failed to parse document content for source ${sourceId || 'unknown'}`, { error });
        return ""; // Return empty string if parsing fails to not break the chat flow.
    }

    return textContent;
}
