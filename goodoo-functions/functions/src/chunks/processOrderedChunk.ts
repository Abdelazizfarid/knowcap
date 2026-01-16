import { onMessagePublished } from "firebase-functions/v2/pubsub";
import { logger } from "firebase-functions";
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
import ffmpeg from "fluent-ffmpeg";
import ffmpegInstaller from "@ffmpeg-installer/ffmpeg";

ffmpeg.setFfmpegPath(ffmpegInstaller.path);

const apiKey = defineSecret("GENKIT_API_KEY");

function getGenkitInstance() {
  return genkit({
    plugins: [
      googleAI({
        apiKey: apiKey.value(),
      }),
    ],
    model: googleAI.model("gemini-2.5-pro"),
  });
}

async function getFileDownloadUrl(
  filePath: string,
  recordingType?: string,
): Promise<string> {
  const bucket = getStorageInstance().bucket();
  const file = bucket.file(filePath);

  const isEmulator = process.env.FUNCTIONS_EMULATOR === "true";

  if (isEmulator) {
    logger.info(
      "Running in emulator - using base64 data URL instead of signed URL",
    );
    const [fileBuffer] = await file.download();

    let contentType: string;
    if (filePath.includes(".webm")) {
      contentType = recordingType === "microphone"
        ? "audio/webm"
        : "video/webm";
    } else {
      contentType = "application/octet-stream";
    }

    const base64Data = fileBuffer.toString("base64");
    const dataUrl = `data:${contentType};base64,${base64Data}`;

    logger.info(`Created base64 data URL for ${filePath}`, {
      filePath,
      recordingType,
      contentType,
      dataSize: base64Data.length,
    });
    return dataUrl;
  } else {
    const [url] = await file.getSignedUrl({
      action: "read",
      expires: Date.now() + 15 * 60 * 1000, // 15 minutes
    });
    return url;
  }
}

interface AiTranscriptEntry {
  content: string;
  timestamp: number;
  type: "visual" | "audio" | "mixed";
}

const TranscriptSchema = z.object({
  transcript: z
    .array(
      z.object({
        content: z.string()
          .describe(
            "Description of the event. For 'audio' or 'mixed' types, this should be the spoken content. For 'visual' type, it should describe the visual action in brackets (e.g., [User clicks on Send button]).",
          ),
        timestamp: z.number()
          .describe(
            "Timestamp in seconds from the start of the chunk (e.g., 1, 2, 84).",
          ),
        type: z.enum(["visual", "audio", "mixed"])
          .describe(
            "Type of event: 'visual' for UI actions, 'audio' for speech, 'mixed' for combined events.",
          ),
      }),
    )
    .describe("Array of transcript entries in chronological order."),
});

export const processOrderedChunk = onMessagePublished(
  {
    topic: "chunk-analysis-queue",
    secrets: [apiKey],
    timeoutSeconds: 540,
    memory: "1GiB",
    retry: true, // Enable infrastructure retries
  },
  async (event) => {
    const message = event.data.message;
    let recordingId, chunkId, filePath;

    try {
      const messageData = JSON.parse(Buffer.from(message.data, "base64").toString("utf8"));
      recordingId = messageData.recordingId;
      chunkId = messageData.chunkId;
      filePath = messageData.filePath;
      logger.info(`Received and parsed message for chunk ${chunkId}`, { messageData });
    } catch (e) {
      logger.error("Failed to parse Pub/Sub message data.", { 
        error: e, 
        rawData: message.data 
      });
      return; // Acknowledge and stop
    }

    const chunkFilename = chunkId;

    if (!recordingId || !chunkFilename || !filePath) {
      logger.error(
        "Invalid Pub/Sub message: missing recordingId, chunkId, or filePath",
        { message },
      );
      return; // Acknowledge message to prevent retries
    }

    const db = getFirestoreInstance();
    const chunkRef = db.collection("Recordings").doc(recordingId).collection(
      "Chunks",
    ).doc(chunkFilename);

    try {
      const chunkSnapshot = await chunkRef.get();
      if (!chunkSnapshot.exists) {
        throw new Error(`Chunk document ${chunkFilename} not found.`);
      }
      const chunkData = chunkSnapshot.data();
      if (!chunkData) {
        throw new Error(`Chunk data for ${chunkFilename} is empty.`);
      }

      if (chunkData.analyzed) {
        logger.info(
          `Chunk ${chunkFilename} has already been analyzed. Skipping.`,
        );
        return;
      }

      const startTime = Date.now();
      const recordingRef = db.collection("Recordings").doc(recordingId);
      const recordingDoc = await recordingRef.get();
      const recordingData = recordingDoc.data();

      if (!recordingData) {
        throw new Error(`Recording ${recordingId} not found`);
      }

      const projectId = recordingData.projectId;
      if (!projectId) {
        throw new Error(`Recording ${recordingId} is missing a projectId.`);
      }

      // The file at `filePath` is the transcoded one, ready for analysis.
      const downloadUrl = await getFileDownloadUrl(
        filePath,
        recordingData.type,
      );

      const sourceRef = db.collection("Projects").doc(projectId).collection(
        "Sources",
      ).doc(recordingId);
      const sourceDoc = await sourceRef.get();

      let previousTranscriptionText = "";
      if (sourceDoc.exists) {
        const sourceData = sourceDoc.data();
        if (sourceData?.version_transcriptions === 2) {
          const transcriptionsSnapshot = await sourceRef.collection("Transcriptions").orderBy("timestamp_seconds", "desc").limit(5).get();
          if (!transcriptionsSnapshot.empty) {
            previousTranscriptionText = transcriptionsSnapshot.docs
              .reverse()
              .map((doc) => {
                const t = doc.data();
                return `[${t.timestamp}] ${t.content}`;
              })
              .join("\n");
          }
        } else {
          // Fallback for old format
          const transcription = sourceData?.transcription || [];
          previousTranscriptionText = transcription
            .slice(-5)
            .map((t: { content: string; timestamp: string }) => `[${t.timestamp}] ${t.content}`)
            .join("\n");
        }
      }

      const chunkDurationSeconds = chunkData.duration ? chunkData.duration / 1000 : 10;

      const { prompt: combinedPrompt, model, temperature } = await getPrompt(
        "analyzing-recording-for-transcription",
        {
          previous_transcription: previousTranscriptionText,
          chunk_duration_seconds: chunkDurationSeconds,
        },
      );

      const chunkIndex = chunkData.chunkIndex;

      // Calculate the offset by summing durations from the chunkDurations map
      const chunkDurationsMap = recordingData.chunkDurations || {};
      const totalOffsetMs = Object.keys(chunkDurationsMap)
        .filter((key) => parseInt(key, 10) < chunkIndex)
        .reduce((sum, key) => sum + (chunkDurationsMap[key] || 0), 0);

      const contentType = recordingData.type === "microphone"
        ? "audio/webm"
        : "video/webm";
      const ai = getGenkitInstance();
      const mediaObject = downloadUrl.startsWith("data:")
        ? { url: downloadUrl }
        : { url: downloadUrl, contentType };
      const promptParts = [{ media: mediaObject }, { text: combinedPrompt }];

      const result = await ai.generate({
        prompt: promptParts,
        model: googleAI.model(model.modelId),
        output: { schema: TranscriptSchema },
        config: { temperature },
      });

      const projectDoc = await db.collection("Projects").doc(projectId).get();
      const organizationId = projectDoc.data()?.organizationId;
      if (organizationId) {
        await consumeCredits({
          projectId,
          organizationId,
          actorUserId: recordingData.userId || "",
          action: "RECORDING_ANALYSIS",
          model: model,
          tokenUsage: {
            inputTokens: result.usage?.inputTokens ?? 0,
            outputTokens: result.usage?.outputTokens ?? 0,
          },
          context: {
            recordingId: recordingId,
            chunkId: chunkFilename,
            sourceType: "recording",
          },
        });
      }

      const output = result.output;
      if (!output || !output.transcript) {
        throw new Error(
          "AI response was invalid or missing the transcript array.",
        );
      }

      const { transcript } = output;
      const offsetTranscript = offsetTranscriptTimestamps(
        transcript,
        totalOffsetMs,
      );

      const processingTimeMs = Date.now() - startTime;

      // Finalization Transaction - ensures idempotency and transactional integrity
      await db.runTransaction(async (transaction) => {
        // ALL READS MUST COME FIRST (Firestore requirement)

        // 1. Re-read chunk document to check if already analyzed (idempotency)
        const freshChunkSnapshot = await transaction.get(chunkRef);
        const freshChunkData = freshChunkSnapshot.data();

        // 2. Read recording document for atomic counter
        const currentRecordingSnapshot = await transaction.get(recordingRef);
        const currentRecordingData = currentRecordingSnapshot.data();

        // Idempotency check - exit early if already processed
        if (freshChunkData?.analyzed) {
          logger.warn(
            `Race condition detected: Chunk ${chunkFilename} was already analyzed. Exiting transaction.`,
          );
          return; // Exit gracefully, no writes needed
        }

        // Calculate new counter value
        const currentAnalyzedChunks =
          currentRecordingData?.metadata?.analyzedChunks || 0;
        const newAnalyzedChunks = currentAnalyzedChunks + 1;
        const totalChunks = currentRecordingData?.metadata?.totalChunks;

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
          transcript: offsetTranscript,
          rawTranscript: transcript,
          error: null,
        });

        // Update recording document with new counter value
        transaction.update(recordingRef, {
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
            `All ${totalChunks} chunks for recording ${recordingId} have been analyzed. Transcribing flag removed.`,
          );
        }
      });

      logger.info(`Successfully analyzed chunk ${chunkFilename}.`);
    } catch (error) {
      logger.error(
        `Analysis failed for chunk ${chunkId}, will attempt retry.`,
        { error },
      );
      throw error; // Re-throw to trigger Pub/Sub retry
    }
  },
);

function offsetTranscriptTimestamps(
  transcript: AiTranscriptEntry[],
  baseOffsetMs: number,
): {
  content: string;
  timestamp: string; // MM:SS.ms
  timestamp_seconds: number;
  offset: number;
  type: "visual" | "audio" | "mixed";
}[] {
  return transcript.map((entry) => {
    const timestampMs = entry.timestamp * 1000;
    const totalMsInSession = timestampMs + baseOffsetMs;

    const totalSecondsInSession = Math.floor(totalMsInSession / 1000);
    const minutes = Math.floor(totalSecondsInSession / 60);
    const seconds = totalSecondsInSession % 60;
    const milliseconds = Math.floor(totalMsInSession % 1000);

    const newTimestamp = `${String(minutes).padStart(2, "0")}:${
      String(
        seconds,
      ).padStart(2, "0")
    }.${String(milliseconds).padStart(3, "0")}`;

    return {
      content: entry.content,
      type: entry.type,
      timestamp: newTimestamp,
      timestamp_seconds: totalSecondsInSession + (milliseconds / 1000),
      offset: baseOffsetMs,
    };
  });
}
