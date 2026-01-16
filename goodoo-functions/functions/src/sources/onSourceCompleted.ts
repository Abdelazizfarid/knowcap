import { onDocumentUpdated } from "firebase-functions/v2/firestore";
import * as logger from "firebase-functions/logger";
import { genkit, z } from "genkit";
import { googleAI } from "@genkit-ai/googleai";
import { defineSecret } from "firebase-functions/params";
import { getPrompt } from "../prompts/promptManager";
import { getFirestoreInstance } from "../utils/firebaseAdmin";
import { FieldValue } from "firebase-admin/firestore";
import { PubSub } from "@google-cloud/pubsub";

const apiKey = defineSecret("GENKIT_API_KEY");
const pubSubClient = new PubSub();
const RAG_INDEXING_TOPIC = "source-indexing-queue";

function getGenkitInstance() {
  return genkit({
    plugins: [
      googleAI({
        apiKey: apiKey.value(),
      }),
    ],
    model: googleAI.model("gemini-2.5-flash"),
  });
}

const SummaryResponseSchema = z.object({
  title: z.string().describe("A short, concise title for the content."),
  description: z.string().describe("A brief summary of the content."),
  tags: z.array(z.string())
    .optional()
    .describe(
      "A list of relevant tags for this content. Use existing tags if possible.",
    ),
});

export const onSourceCompleted = onDocumentUpdated(
  {
    document: "Projects/{projectId}/Sources/{sourceId}",
    secrets: [apiKey],
    memory: "1GiB",
    timeoutSeconds: 120,
  },
  async (event) => {
    const beforeData = event.data?.before.data();
    const afterData = event.data?.after.data();
    const { projectId, sourceId } = event.params;

    if (!afterData) {
      logger.info("No after data found, exiting function.");
      return;
    }

    // We only want to trigger when a source is marked as 'completed'
    if (
      beforeData?.status === "completed" || afterData.status !== "completed"
    ) {
      logger.info(`Source ${sourceId} was not just completed, skipping.`);
      return;
    }

    const sourceType = afterData.type;
    const sourceRef = event.data!.after.ref;
    const db = getFirestoreInstance();

    // --- RAG Indexing Trigger ---
    const ragSupportedTypes = ["meeting", "recording", "video", "audio"];
    if (ragSupportedTypes.includes(sourceType)) {
      logger.info(
        `Source ${sourceId} of type ${sourceType} is ready for RAG indexing. Publishing to queue.`,
      );
      try {
        const messageData = { projectId, sourceId };
        await pubSubClient.topic(RAG_INDEXING_TOPIC).publishMessage({
          json: messageData,
        });
        logger.info(
          `Successfully published message for source ${sourceId} to RAG indexing queue.`,
        );
      } catch (error) {
        logger.error(
          `Failed to publish RAG indexing message for source ${sourceId}:`,
          error,
        );
      }
    }

    // Only proceed for summary generation for supported types
    if (sourceType !== "meeting" && sourceType !== "recording") {
      logger.info(
        `Source type "${sourceType}" is not supported for summary generation, skipping.`,
      );
      return;
    }

    logger.info(
      `Source ${sourceId} of type ${sourceType} completed. Generating title, description, and tags.`,
    );

    if (!event.data) {
      logger.error("No data found in event.");
      return;
    }

    try {
      const sourceData = afterData;
      let transcriptionText = "";

      if (sourceData.version_transcriptions === 2) {
        const transcriptionsSnapshot = await sourceRef.collection(
          "Transcriptions",
        ).orderBy("timestamp_seconds", "asc").limit(50).get();
        if (!transcriptionsSnapshot.empty) {
          transcriptionText = transcriptionsSnapshot.docs.map((doc) =>
            doc.data().content
          ).join("\n");
        }
      } else if (
        sourceData.transcription && sourceData.transcription.length > 0
      ) {
        transcriptionText = sourceData.transcription
          .slice(0, 50)
          .map((t: { content: string }) => t.content)
          .join("\n");
      }

      if (!transcriptionText) {
        logger.info(`No transcription found for source ${sourceId}.`);
        return;
      }

      const tagsSnapshot = await db
        .collection("Projects")
        .doc(projectId)
        .collection("Tags")
        .get();
      const existingTags = tagsSnapshot.docs.map((doc) => doc.id).join(", ");

      let promptName = "";
      const promptVariables: Record<string, any> = {
        transcription: transcriptionText,
        existing_tags: existingTags,
      };

      if (sourceType === "meeting") {
        promptName = "generating-meeting-summary";
      } else if (sourceType === "recording") {
        promptName = "generating-recording-summary";
        promptVariables.media_type = sourceData.media_type || "unknown";
      }

      const {
        prompt,
        model,
        temperature,
      } = await getPrompt(promptName, promptVariables);

      const ai = getGenkitInstance();
      const result = await ai.generate({
        prompt,
        model: googleAI.model(model.modelId),
        config: { temperature },
        output: { schema: SummaryResponseSchema },
      });

      const summary = result.output;

      if (summary) {
        const batch = db.batch();
        const tagsRef = db
          .collection("Projects")
          .doc(projectId)
          .collection("Tags");

        const sourceTags = summary.tags || [];
        if (sourceTags.length > 0) {
          for (const tagName of sourceTags) {
            const tagId = tagName.replace(/\//g, "-");
            const tagRef = tagsRef.doc(tagId);
            batch.set(
              tagRef,
              { name: tagName, createdAt: FieldValue.serverTimestamp() },
              { merge: true },
            );
          }
        }

        const updateData: any = {
          title: summary.title,
          description: summary.description,
          tags: sourceTags,
        };

        if (sourceType === "meeting") {
          const sessionRef = db.collection("Sessions").doc(sourceId);
          const speakersSnapshot = await sessionRef.collection("Speakers")
            .get();
          if (!speakersSnapshot.empty) {
            updateData.speakers = speakersSnapshot.docs.map((doc) => {
              const { id, name, is_host } = doc.data();
              return { id, name, is_host };
            });
          }
        }

        batch.update(sourceRef, updateData);
        await batch.commit();

        logger.info(
          `Generated title, description, and tags for source ${sourceId}.`,
        );
      } else {
        logger.error(`Failed to generate summary for source ${sourceId}.`);
      }
    } catch (error) {
      logger.error(`Error generating summary for source ${sourceId}:`, error);
    }
  },
);
