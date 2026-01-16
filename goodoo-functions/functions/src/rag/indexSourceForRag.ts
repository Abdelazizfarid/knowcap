
import { onMessagePublished } from "firebase-functions/v2/pubsub";
import * as logger from "firebase-functions/logger";
import { getFirestoreInstance } from "../utils/firebaseAdmin";
import { FieldValue } from "firebase-admin/firestore";
import { genkit, GenkitError } from "genkit";
import { googleAI } from "@genkit-ai/googleai";
import { defineSecret } from "firebase-functions/params";

const apiKey = defineSecret("GENKIT_API_KEY");

const RAG_INDEXING_TOPIC = "source-indexing-queue";

function getGenkitInstance() {
  return genkit({
    plugins: [
      googleAI({
        apiKey: apiKey.value(),
      }),
    ],
  });
}

// Simple text chunking function
function chunkText(text: string, chunkSize: number, overlap: number): string[] {
    const chunks: string[] = [];
    let i = 0;
    while (i < text.length) {
        const end = i + chunkSize;
        chunks.push(text.slice(i, end));
        i += chunkSize - overlap;
    }
    return chunks.filter(chunk => chunk.trim() !== ""); // Filter out empty chunks
}


export const indexSourceForRag = onMessagePublished(
  {
    topic: RAG_INDEXING_TOPIC,
    secrets: [apiKey],
    timeoutSeconds: 540,
    memory: "1GiB",
  },
  async (event) => {
    const { projectId, sourceId } = event.data.message.json;

    if (!projectId || !sourceId) {
      logger.error("Invalid Pub/Sub message: missing projectId or sourceId", { message: event.data.message.json });
      return;
    }

    logger.info(`[${sourceId}] Starting RAG indexing process for project ${projectId}.`);

    const db = getFirestoreInstance();
    const sourceRef = db.collection("Projects").doc(projectId).collection("Sources").doc(sourceId);

    try {
        const sourceDoc = await sourceRef.get();
        if (!sourceDoc.exists) {
            throw new Error(`Source document ${sourceId} not found.`);
        }
        const sourceData = sourceDoc.data();
        if (!sourceData) {
            throw new Error(`Source data for ${sourceId} is empty.`);
        }

        // 1. Get transcription content
        let transcriptionText = "";
        let transcriptionEntries: any[] = [];
        if (sourceData.version_transcriptions === 2) {
            const transcriptionsSnapshot = await sourceRef.collection("Transcriptions").orderBy("timestamp_seconds").get();
            if (!transcriptionsSnapshot.empty) {
                transcriptionEntries = transcriptionsSnapshot.docs.map(doc => doc.data());
            }
        } else if (sourceData.transcription && Array.isArray(sourceData.transcription)) {
            transcriptionEntries = sourceData.transcription;
        }

        if (transcriptionEntries.length > 0) {
            transcriptionText = transcriptionEntries.map((t: any) => `[${t.timestamp}] ${t.speaker ? t.speaker + ': ' : ''}${t.content}`).join("\n");
        }

        if (!transcriptionText) {
            logger.info(`[${sourceId}] No transcription content found. Skipping indexing.`);
            await sourceRef.update({ isIndexedForRag: true, "metadata.updatedAt": FieldValue.serverTimestamp() });
            return;
        }

        // 2. Chunk the text
        const chunks = chunkText(transcriptionText, 1500, 150); // Chunk size of 1500, overlap of 150
        logger.info(`[${sourceId}] Split transcription into ${chunks.length} chunks.`);

        if (chunks.length === 0) {
            logger.info(`[${sourceId}] No chunks to index.`);
            await sourceRef.update({ isIndexedForRag: true, "metadata.updatedAt": FieldValue.serverTimestamp() });
            return;
        }

        // 3. Generate embeddings and save to RagIndex
        const ai = getGenkitInstance();
        const embedder = googleAI.embedder('text-embedding-004');
        const ragIndexRef = db.collection("RagIndex");
        const firestoreBatch = db.batch();

        for (const chunk of chunks) {
            logger.info(`[${sourceId}] Generating embedding for chunk...`, {
                chunkPreview: chunk.substring(0, 100) + "...",
            });

            const embeddingResponse = await ai.embed({
                embedder,
                content: chunk,
            });

            logger.info(`[${sourceId}] Embedding generated successfully.`, {
                vectorDimension: embeddingResponse[0].embedding.length,
            });

            const docRef = ragIndexRef.doc();
            firestoreBatch.set(docRef, {
                projectId,
                sourceId,
                content: chunk,
                embedding: FieldValue.vector(embeddingResponse[0].embedding),
                createdAt: FieldValue.serverTimestamp(),
            });
        }
        
        // 4. Mark source as indexed
        firestoreBatch.update(sourceRef, {
            isIndexedForRag: true,
            "metadata.updatedAt": FieldValue.serverTimestamp(),
        });

        await firestoreBatch.commit();

        logger.info(`[${sourceId}] Successfully indexed ${chunks.length} chunks.`);

    } catch (error) {
      logger.error(`[${sourceId}] Failed to index source for RAG:`, error);
      const errorMessage = error instanceof GenkitError ? `GenkitError: ${error.message} (Details: ${error.detail})` :
                           error instanceof Error ? error.message : "Unknown error";
      await sourceRef.update({
          isIndexedForRag: false,
          ragIndexingError: errorMessage,
      }).catch();
    }
  },
);
