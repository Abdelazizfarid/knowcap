import { HttpsError, onCall } from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";
import { getFirestoreInstance, getStorageInstance } from "../utils/firebaseAdmin";
import { Packer, Document, Paragraph, TextRun } from "docx";
import { Readable } from "stream";

// Define the request interface for the callable function
interface ExportTranscriptionsAsWordRequest {
  auth?: {
    uid: string;
  };
  data: {
    projectId: string;
    sourceId: string;
  };
}

async function generateSignedUrl(storagePath: string): Promise<string> {
    const bucket = getStorageInstance().bucket();
    const file = bucket.file(storagePath);

    const [exists] = await file.exists();
    if (!exists) {
        throw new HttpsError("not-found", "The specified file does not exist in storage.");
    }

    const [url] = await file.getSignedUrl({
        action: "read",
        expires: Date.now() + 15 * 60 * 1000, // 15 minutes
    });
    return url;
}


export const exportTranscriptionsAsWord = onCall(
  { memory: "1GiB", timeoutSeconds: 120, minInstances: 0 },
  async (request: ExportTranscriptionsAsWordRequest) => {
    // 1. Validate authentication and input data
    if (!request.auth) {
      logger.error("Authentication required for exportTranscriptionsAsWord.");
      throw new HttpsError("unauthenticated", "Authentication required.");
    }

    const { projectId, sourceId } = request.data;
    if (!projectId || !sourceId) {
      logger.error("Missing projectId or sourceId in request.");
      throw new HttpsError(
        "invalid-argument",
        "Missing projectId or sourceId.",
      );
    }

    const { uid } = request.auth;
    const db = getFirestoreInstance();
    const storage = getStorageInstance();
    const bucket = storage.bucket();

    try {
        // 2. Check user permissions
        const memberRef = db.collection("Projects").doc(projectId).collection("Members").doc(uid);
        const memberDoc = await memberRef.get();
        if (!memberDoc.exists) {
            throw new HttpsError("permission-denied", "You are not a member of this project.");
        }

        // 3. Define file path and check if it already exists
        const wordFilePath = `projects/${projectId}/sources/${sourceId}/exports/${sourceId}.docx`;
        const wordFile = bucket.file(wordFilePath);
        const [fileExists] = await wordFile.exists();

        if (fileExists) {
            logger.info(`Word file for source ${sourceId} already exists. Returning signed URL.`);
            return { success: true, url: await generateSignedUrl(wordFilePath) };
        }

        // 4. Fetch source and transcription data
        const sourceRef = db.collection("Projects").doc(projectId).collection("Sources").doc(sourceId);
        const sourceDoc = await sourceRef.get();
        if (!sourceDoc.exists) {
            throw new HttpsError("not-found", "Source document not found.");
        }
        const sourceData = sourceDoc.data();
        if (!sourceData) {
            throw new HttpsError("not-found", "Source data is missing.");
        }

        const allowedTypes = ["meeting", "video", "recording", "audio"];
        if (!allowedTypes.includes(sourceData.type)) {
            throw new HttpsError("invalid-argument", `Source type "${sourceData.type}" is not supported for Word export.`);
        }

        let transcriptions: any[] = [];
        if (sourceData.version_transcriptions === 2) {
            const transcriptionsSnapshot = await sourceRef.collection("Transcriptions").orderBy("timestamp_seconds").get();
            if (!transcriptionsSnapshot.empty) {
                transcriptions = transcriptionsSnapshot.docs.map(doc => doc.data());
            }
        } else if (sourceData.transcription && Array.isArray(sourceData.transcription)) {
            transcriptions = sourceData.transcription;
        }

        if (transcriptions.length === 0) {
            throw new HttpsError("not-found", "No transcriptions available for this source.");
        }

        // 5. Generate Word document
        const doc = new Document({
            sections: [{
                properties: {},
                children: [
                    new Paragraph({
                        children: [
                            new TextRun({
                                text: sourceData.title || "Transcription",
                                bold: true,
                                size: 32,
                            }),
                        ],
                    }),
                    new Paragraph({ text: "" }), // Spacer
                    ...transcriptions.flatMap(t => [
                        new Paragraph({
                            children: [
                                new TextRun({
                                    text: `[${t.timestamp}]`,
                                    bold: true,
                                }),
                                new TextRun({
                                    text: ` ${t.content}`,
                                }),
                            ],
                        }),
                        new Paragraph({ text: "" }), // Spacer between entries
                    ]),
                ],
            }],
        });

        const buffer = await Packer.toBuffer(doc);

        // 6. Upload the new Word file to storage
        const stream = new Readable();
        stream.push(buffer);
        stream.push(null);

        await new Promise((resolve, reject) => {
            const writeStream = wordFile.createWriteStream({
                metadata: {
                    contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                },
            });
            stream.pipe(writeStream).on('finish', resolve).on('error', reject);
        });

        logger.info(`Successfully created and uploaded Word file for source ${sourceId}.`);

        // 7. Generate and return the signed URL for the new file
        return { success: true, url: await generateSignedUrl(wordFilePath) };

    } catch (error) {
        logger.error(
            `Failed to export transcriptions for source ${sourceId} in project ${projectId}:`,
            error,
        );
        if (error instanceof HttpsError) {
            throw error;
        }
        throw new HttpsError(
            "internal",
            "Failed to export transcriptions as Word document.",
        );
    }
  },
);