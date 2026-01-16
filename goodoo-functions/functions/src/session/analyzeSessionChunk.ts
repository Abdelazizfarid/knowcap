import { onMessagePublished } from "firebase-functions/v2/pubsub";
import { logger } from "firebase-functions/v2";
import { FieldValue } from "firebase-admin/firestore";
import { defineSecret } from "firebase-functions/params";
import { getPrompt } from "../prompts/promptManager";
import { consumeCredits } from "../utils/consumeCredits";
import {
  getFirestoreInstance,
  getStorageInstance,
} from "../utils/firebaseAdmin";
import { genkit, z } from "genkit";
import { googleAI } from "@genkit-ai/googleai";

// Define secrets and initialize Genkit
const apiKey = defineSecret("GENKIT_API_KEY");
function getGenkitInstance() {
  return genkit({
    plugins: [googleAI({ apiKey: apiKey.value() })],
    model: googleAI.model("gemini-2.5-pro"),
  });
}

// Define the AI response schema, including the 'speaker' field
const TranscriptSchema = z.object({
  transcript:
    z
      .array(
        z.object({
          content: z.string().describe("The transcribed text or description of a visual event."),
          timestamp: z.number().describe("Timestamp in seconds from the start of the chunk."),
          type: z.enum(["visual", "audio", "mixed"]).describe("Type of event."),
          speaker: z.string().optional().describe("The identified speaker."),
        }),
      )
      .describe("Array of transcript entries in chronological order."),
});

interface Speaker {
  id: string;
  name: string;
  is_host: boolean;
}

interface AiTranscriptEntry {
  content: string;
  timestamp: number;
  type: "visual" | "audio" | "mixed";
  speaker?: string;
}

// Main function triggered by Pub/Sub
export const analyzeSessionChunk = onMessagePublished(
  {
    topic: "session-chunk-analysis-queue",
    secrets: [apiKey],
    timeoutSeconds: 540,
    memory: "1GiB",
    retry: true,
  },
  async (event) => {
    const message = event.data.message;
    const { sessionId, projectId, chunkId, chunkIndex, transcodedPath } = JSON.parse(
      Buffer.from(message.data, "base64").toString("utf8"),
    );

    if (!sessionId || !projectId || !chunkId || !transcodedPath || typeof chunkIndex === 'undefined') {
      logger.error("Invalid Pub/Sub message for session analysis", { message });
      return; // Acknowledge to prevent retries
    }

    const db = getFirestoreInstance();
    const chunkRef = db.collection("Sessions").doc(sessionId).collection("Chunks").doc(chunkId);

    try {
      const chunkSnapshot = await chunkRef.get();
      if (!chunkSnapshot.exists) throw new Error(`Chunk document ${chunkId} not found.`);
      const chunkData = chunkSnapshot.data();
      if (chunkData?.analyzed) {
        logger.info(`Chunk ${chunkId} has already been analyzed. Skipping.`);
        return;
      }

      const startTime = Date.now();
      const sessionRef = db.collection("Sessions").doc(sessionId);
      const sessionDoc = await sessionRef.get();
      const sessionData = sessionDoc.data();

      if (!sessionData) throw new Error(`Session ${sessionId} not found`);

      // 1. Get Signed URL for the transcoded chunk
      const bucket = getStorageInstance().bucket();
      const [downloadUrl] = await bucket.file(transcodedPath).getSignedUrl({
        action: "read",
        expires: Date.now() + 15 * 60 * 1000, // 15 minutes
      });

      // 2. Fetch context: previous transcriptions and speakers
      const sourceRef = db.collection("Projects").doc(projectId).collection("Sources").doc(sessionId);
      const transcriptionsSnapshot = await sourceRef.collection("Transcriptions").orderBy("timestamp_seconds", "desc").limit(5).get();
      const previousTranscriptionText = transcriptionsSnapshot.docs
        .reverse()
        .map((doc) => `[${doc.data().timestamp}] ${doc.data().content}`)
        .join("\n");

      const speakersSnapshot = await sessionRef.collection("Speakers").get();
      const speakers = speakersSnapshot.docs.map((doc) => doc.data() as Speaker);
      const speakerList = speakers.map((s) => `- ${s.name} (ID: ${s.id})`).join("\n") || "No speakers identified.";

      // 3. Get the correct AI prompt for session analysis
      const chunkDurationSeconds = chunkData?.duration ? chunkData.duration / 1000 : 10;
      const { prompt: combinedPrompt, model, temperature, maxOutputTokens, topK, topP } = await getPrompt(
        "analyzing-video-for-transcription",
        {
          speakers: speakerList,
          previous_transcription: previousTranscriptionText,
          chunk_duration_seconds: chunkDurationSeconds,
        },
      );

      // 4. Calculate timestamp offset from the parent session's chunkDurations map
      const chunkDurationsMap = sessionData.chunkDurations || {};
      const totalOffsetMs = Object.keys(chunkDurationsMap)
        .filter((key) => parseInt(key, 10) < chunkIndex)
        .reduce((sum, key) => sum + (chunkDurationsMap[key] || 0), 0);

      // 5. Call the AI model
      const ai = getGenkitInstance();
      const result = await ai.generate({
        prompt: [{ media: { url: downloadUrl, contentType: "video/mp4" } }, { text: combinedPrompt }],
        model: googleAI.model(model.modelId),
        output: { schema: TranscriptSchema },
        config: { temperature, maxOutputTokens, topK, topP },
      });

      const output = result.output;
      if (!output || !output.transcript) {
        throw new Error("AI response was invalid or missing the transcript array.");
      }

      // 6. Consume credits
      const projectDoc = await db.collection("Projects").doc(projectId).get();
      const organizationId = projectDoc.data()?.organizationId;
      if (organizationId) {
        await consumeCredits({
          projectId,
          organizationId,
          actorUserId: sessionData.userId || "",
          action: "RECORDING_ANALYSIS", // This action covers all kinds of recording/session analysis
          model: model,
          tokenUsage: { inputTokens: result.usage?.inputTokens ?? 0, outputTokens: result.usage?.outputTokens ?? 0 },
          context: { recordingId: sessionId, chunkId, sourceType: "meeting" },
        });
      }

      // 7. Process the transcript
      const offsetTranscript = offsetTranscriptTimestamps(output.transcript, totalOffsetMs);
      const processingTimeMs = Date.now() - startTime;

      // Finalization Transaction - ensures idempotency and transactional integrity
      await db.runTransaction(async (transaction) => {
        // ALL READS MUST COME FIRST (Firestore requirement)

        // 1. Re-read chunk document to check if already analyzed (idempotency)
        const freshChunkSnapshot = await transaction.get(chunkRef);
        const freshChunkData = freshChunkSnapshot.data();

        // 2. Read session document for atomic counter
        const currentSessionSnapshot = await transaction.get(sessionRef);
        const currentSessionData = currentSessionSnapshot.data();

        // Idempotency check - exit early if already processed
        if (freshChunkData?.analyzed) {
          logger.warn(
            `Race condition detected: Chunk ${chunkId} was already analyzed. Exiting transaction.`,
          );
          return; // Exit gracefully, no writes needed
        }

        // Calculate new counter value
        const currentAnalyzedChunks =
          currentSessionData?.metadata?.analyzedChunks || 0;
        const newAnalyzedChunks = currentAnalyzedChunks + 1;
        const totalChunks = currentSessionData?.totalChunks;

        // ALL WRITES COME AFTER ALL READS

        // Write transcriptions to subcollection
        if (offsetTranscript.length > 0) {
          const transcriptionsRef = sourceRef.collection("Transcriptions");
          offsetTranscript.forEach((entry) => {
            const docRef = transcriptionsRef.doc();
            transaction.set(docRef, entry);
          });

          // Update the main source document's updatedAt timestamp
          transaction.update(sourceRef, {
            "metadata.updatedAt": FieldValue.serverTimestamp(),
          });
        }

        // Update chunk document to mark as analyzed
        transaction.update(chunkRef, {
          analyzed: true,
          analyzedAt: FieldValue.serverTimestamp(),
          processingTimeMs,
          transcript: offsetTranscript, // Storing for potential debugging
          error: null,
        });

        // Update session document with new counter value
        transaction.update(sessionRef, {
          "metadata.analyzedChunks": newAnalyzedChunks,
        });

        // Check if all chunks are analyzed using the new count
        if (
          typeof totalChunks === "number" &&
          totalChunks > 0 &&
          newAnalyzedChunks >= totalChunks
        ) {
          transaction.update(sourceRef, {
            transcribing: FieldValue.delete(),
          });
          logger.info(
            `All ${totalChunks} chunks for session ${sessionId} have been analyzed. Transcribing flag removed.`,
          );
        }
      });

      logger.info(`Successfully analyzed session chunk ${chunkId}.`);
    } catch (error) {
      logger.error(
        `Analysis failed for session chunk ${chunkId}. Error: ${
          error instanceof Error ? error.message : String(error)
        }`,
        { error },
      );
      throw error; // Re-throw to trigger Pub/Sub retry
    }
  },
);

// Helper function to format timestamps
function offsetTranscriptTimestamps(
  transcript: AiTranscriptEntry[],
  baseOffsetMs: number,
) {
  return transcript.map((entry) => {
    const timestampMs = entry.timestamp * 1000;
    const totalMsInSession = timestampMs + baseOffsetMs;
    const totalSecondsInSession = Math.floor(totalMsInSession / 1000);
    const minutes = Math.floor(totalSecondsInSession / 60);
    const seconds = totalSecondsInSession % 60;
    const milliseconds = Math.floor(totalMsInSession % 1000);

    const newTimestamp = `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}.${String(milliseconds).padStart(3, "0")}`;

    return {
      ...entry,
      timestamp: newTimestamp,
      timestamp_seconds: totalSecondsInSession + milliseconds / 1000,
      og_timestamp: entry.timestamp,
      offset: baseOffsetMs,
    };
  });
}
