/**
 * Firebase trigger to process artifact generation from a queue.
 */
import { onDocumentCreated } from "firebase-functions/v2/firestore";
import * as logger from "firebase-functions/logger";
import {
  getFirestoreInstance,
  getStorageInstance,
} from "../utils/firebaseAdmin";
import { genkit, z } from "genkit";
import { googleAI } from "@genkit-ai/googleai";
import { defineSecret } from "firebase-functions/params";
import mustache from "mustache";
import { consumeCredits } from "../utils/consumeCredits";
import { FieldValue } from "firebase-admin/firestore";
import { GoogleAIFileManager } from "@google/generative-ai/server";
import * as os from "os";
import * as fs from "fs/promises";
import path from "path";
import { v4 as uuidv4 } from "uuid";
import { defineFirestoreRetriever } from "@genkit-ai/firebase";

// Define API key as a secret parameter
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

// Schemas from generateArtifactFromPrompt.ts
const ArtifactSchema = z.object({
  type: z.enum(["artifact"]),
  name: z.string().describe("A short, descriptive name for the artifact."),
  description: z.string().describe(
    "A short summary of what the artifact is about.",
  ),
  content: z.string().describe("HTML content for the artifact"),
  tags: z.array(z.string()).optional().describe(
    "A list of relevant tags for this artifact. Use existing tags if possible.",
  ),
  usedSourceUrls: z.array(z.string()).optional().describe(
    "A list of the embeddable source URLs that were included in the artifact content.",
  ),
});

const AIResponseSchema = z.object({
  parts: z.array(ArtifactSchema).describe(
    "The structured response from the AI, expecting only artifacts.",
  ),
});

// Helper from onMessageWritten.ts
async function waitForFileActive(
  fileManager: GoogleAIFileManager,
  fileName: string,
): Promise<any> {
  const MAX_RETRIES = 1000;
  const RETRY_DELAY_MS = 5000; // 5 seconds

  for (let i = 0; i < MAX_RETRIES; i++) {
    const file = await fileManager.getFile(fileName);
    if (file.state === "ACTIVE") {
      return file;
    } else if (file.state === "FAILED") {
      throw new Error(`File ${fileName} processing failed.`);
    }
    await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
  }
  throw new Error(`File ${fileName} did not become active in time.`);
}

export const onArtifactQueued = onDocumentCreated(
  {
    document: "Projects/{projectId}/ArtifactQueue/{queueId}",
    secrets: [apiKey],
    memory: "1GiB",
    cpu: 2,
    concurrency: 1,
    maxInstances: 30,
    timeoutSeconds: 540,
  },
  async (event) => {
    const { projectId, queueId } = event.params;
    const queueSnapshot = event.data;

    if (!queueSnapshot) {
      logger.info(`[${queueId}] No queue data found, exiting function.`);
      return;
    }

    const queueData = queueSnapshot.data();
    if (!queueData || queueData.status !== "pending") {
      logger.info(`[${queueId}] Queue item is not in pending state.`);
      return;
    }

    const { uid, sourceIds, promptId } = queueData;
    const db = getFirestoreInstance();

    logger.info(
      `[${queueId}] Processing artifact queue item for project ${projectId}`,
      {
        queueId,
        projectId,
        uid,
        sourceIds,
        promptId,
      },
    );

    try {
      // 1. Fetch the artifact prompt
      logger.info(`[${queueId}] Fetching artifact prompt: ${promptId}`);
      const artifactPromptDoc = await db.collection("ArtifactPrompts").doc(
        promptId,
      ).get();
      if (!artifactPromptDoc.exists) {
        throw new Error(`Artifact prompt with ID ${promptId} not found.`);
      }
      const artifactPromptData = artifactPromptDoc.data();
      if (!artifactPromptData || artifactPromptData.status !== true) {
        throw new Error(`Artifact prompt ${promptId} is invalid or disabled.`);
      }
      logger.info(`[${queueId}] Successfully fetched artifact prompt.`);

      // 2. Fetch and process context from sources
      logger.info(
        `[${queueId}] Starting to fetch and process ${sourceIds.length} sources.`,
      );
      const ai = getGenkitInstance();
      const ragConfigDoc = await db.collection("Configuration").doc("RAG").get();
      const ragConfig = ragConfigDoc.data() || {};
      const embedder = ragConfig["artifactPrompts.embedder"] || "text-embedding-004";
      const distanceThreshold = ragConfig["artifactPrompts.distanceThreshold"] || 0.6;
      const distanceMeasure = ragConfig["artifactPrompts.distanceMeasure"] || "COSINE";

      const goodoRetriever = defineFirestoreRetriever(ai, {
        name: `goodo-artifact-rag-retriever-${projectId}`,
        firestore: db,
        collection: "RagIndex",
        contentField: "content",
        vectorField: "embedding",
        embedder: googleAI.embedder(embedder),
        distanceThreshold,
        distanceMeasure,
      });
      let contextContent = "";
      const mediaParts: any[] = [];
      const allTags = new Set<string>();
      const sourcesRef = db.collection("Projects").doc(projectId).collection(
        "Sources",
      );
      const storage = getStorageInstance();
      const bucket = storage.bucket();

      const publicUrlDetailsMap = new Map<string, {
        sourceId: string;
        originalStoragePath: string;
      }>();
      const embeddableSourceTypes = new Set([
        "video",
        "meeting",
        "recording",
        "audio",
      ]);

      const mediaTypesToUseTranscription = new Set([
        "audio",
        "video",
        "meeting",
        "recording",
      ]);
      const textLikeMimeTypes = new Set([
        "text/plain",
        "text/markdown",
        "text/csv",
        "text/html",
        "text/css",
        "text/javascript",
        "text/xml",
        "text/x-python",
        "text/x-java-source",
        "text/x-c",
        "text/x-csharp",
        "text/x-c++src",
        "text/x-ruby",
        "text/x-php",
        "text/x-go",
        "text/x-swift",
        "text/x-kotlin",
        "text/rust",
        "text/typescript",
        "text/tsx",
        "application/json",
        "application/x-sh",
        "application/x-httpd-php",
        "application/xml",
        "application/sql",
        "application/x-yaml",
        "text/yaml",
        "application/toml",
        "image/svg+xml",
      ]);
      const fileManager = new GoogleAIFileManager(apiKey.value());

      for (const sourceId of sourceIds) {
        logger.info(`[${queueId}] Processing source: ${sourceId}`);
        const sourceDoc = await sourcesRef.doc(sourceId).get();
        if (sourceDoc.exists) {
          const sourceData = sourceDoc.data();
          if (sourceData) {
            let embeddablePlaceholder = "";
            const originalStoragePath = sourceData.video ||
              sourceData.storagePath;

            if (
              embeddableSourceTypes.has(sourceData.type) && originalStoragePath
            ) {
              logger.info(
                `[${queueId}] Source ${sourceId} is embeddable. Generating placeholder.`,
              );
              const sourceUid = `source_${uuidv4().replace(/-/g, "").substring(0, 12)
                }`;
              embeddablePlaceholder = `{{${sourceUid}}}`;

              publicUrlDetailsMap.set(sourceUid, {
                sourceId,
                originalStoragePath,
              });
            }

            let sourceHeader = `\n\n--- Source Start ---\n` +
              `ID: ${sourceId}\n` +
              (embeddablePlaceholder
                ? `Embeddable Content Variable(insert as it is): ${embeddablePlaceholder}\n`
                : "") +
              `Title: ${sourceData.title || "N/A"}\n` +
              `Type: ${sourceData.type || "N/A"}\n`;

            if (sourceData.type === "youtube" && sourceData.url) {
              sourceHeader += `URL: ${sourceData.url}\n`;
            }

            sourceHeader += `Description: ${sourceData.description || "N/A"}\n`;

            let sourceStringForPrompt = sourceHeader;
            let sourceStringForLogging = sourceHeader;

            if (sourceData.tags && Array.isArray(sourceData.tags)) {
              const tagsString = `Tags: ${sourceData.tags.join(", ")}\n`;
              sourceStringForPrompt += tagsString;
              sourceStringForLogging += tagsString;
              sourceData.tags.forEach((tag: string) => allTags.add(tag));
            }
            if (sourceData.metadata?.createdAt) {
              const createdAtString =
                `CreatedAt: ${sourceData.metadata.createdAt.toDate().toISOString()}\n`;
              sourceStringForPrompt += createdAtString;
              sourceStringForLogging += createdAtString;
            }

            let ragContentAdded = false;
            const ragIsEnabled = ragConfig["artifactPrompts.enabled"] === true;
            if (ragIsEnabled && sourceData.isIndexedForRag === true) {
              logger.info(`[${queueId}] Source ${sourceId} is indexed for RAG. Performing retrieval.`);
              const userQuery = artifactPromptData.query || artifactPromptData.name;
              logger.info(`[${queueId}] Performing RAG retrieval with query: "${userQuery}"`);

              const retrieveOptions = { where: { sourceId }, limit: 100 };
              const ragResult = await ai.retrieve({
                retriever: goodoRetriever,
                query: userQuery,
                options: retrieveOptions,
              });

              logger.info(`[${queueId}] RAG retrieval returned ${ragResult.length} documents for source ${sourceId}.`);

              if (ragResult.length > 0) {
                const ragContent = ragResult.map((doc: any) => doc.content[0].text).join("\n\n---\n\n");
                sourceStringForPrompt += `Content:\n[This is a summary of the most relevant parts of the source for your query.]\n${ragContent}\n`;
                sourceStringForLogging += `Content: [${ragResult.length} RAG chunks retrieved]\n`;
                ragContentAdded = true;
              } else {
                logger.info(`[${queueId}] RAG retrieval returned no documents for source ${sourceId}. Falling back to full content.`);
              }
            }

            if (!ragContentAdded) {
              if (mediaTypesToUseTranscription.has(sourceData.type)) {
                logger.info(
                  `[${queueId}] Source ${sourceId} is a media type. Using transcription.`,
                );
                let transcriptionContent = "";
                let transcriptionCount = 0;
                if (sourceData.version_transcriptions === 2) {
                  const transcriptionsSnapshot = await sourcesRef.doc(sourceId)
                    .collection("Transcriptions").orderBy("timestamp_seconds")
                    .get();
                  if (!transcriptionsSnapshot.empty) {
                    const transcriptions = transcriptionsSnapshot.docs.map((
                      doc,
                    ) => doc.data());
                    transcriptionContent = JSON.stringify(transcriptions);
                    transcriptionCount = transcriptions.length;
                  }
                } else if (
                  sourceData.transcription &&
                  Array.isArray(sourceData.transcription) &&
                  sourceData.transcription.length > 0
                ) {
                  transcriptionContent = JSON.stringify(sourceData.transcription);
                  transcriptionCount = sourceData.transcription.length;
                }

                if (transcriptionContent) {
                  sourceStringForPrompt += `Content:\n${transcriptionContent}\n`;
                  sourceStringForLogging +=
                    `Content: [${transcriptionCount} transcription entries]\n`;
                } else {
                  const noTranscriptionMessage =
                    "Content: [Media file is not processed. No transcription was available.]\n";
                  sourceStringForPrompt += noTranscriptionMessage;
                  sourceStringForLogging += noTranscriptionMessage;
                }
              } else if (sourceData.storagePath && sourceData.contentType) {
                logger.info(
                  `[${queueId}] Source ${sourceId} has a storage path. Processing file.`,
                );
                const mimeTypeForRequest =
                  textLikeMimeTypes.has(sourceData.contentType)
                    ? "text/plain"
                    : sourceData.contentType;

                if (sourceData.contentType === "application/pdf") {
                  logger.info(`[${queueId}] Processing PDF source: ${sourceId}`);
                  type PDFPage = import("pdf-lib").PDFPage;
                  const { PDFDocument } = require("pdf-lib");
                  const file = bucket.file(sourceData.storagePath);
                  const [fileBuffer] = await file.download();
                  const pdfDoc = await PDFDocument.load(fileBuffer);
                  const pageCount = pdfDoc.getPageCount();
                  const numParts = Math.min(Math.ceil(pageCount / 500), 3);
                  for (let i = 0; i < numParts; i++) {
                    logger.info(
                      `[${queueId}] Processing PDF part ${i + 1
                      }/${numParts} for source ${sourceId}`,
                    );
                    const subDoc = await PDFDocument.create();
                    const startIndex = i * 500;
                    const endIndex = Math.min(startIndex + 500, pageCount);
                    const copiedPages = await subDoc.copyPages(
                      pdfDoc,
                      Array.from(
                        { length: endIndex - startIndex },
                        (_, k) => startIndex + k,
                      ),
                    );
                    copiedPages.forEach((page: PDFPage) => subDoc.addPage(page));
                    const pdfBytes = await subDoc.save();
                    const tempFilePath = path.join(
                      os.tmpdir(),
                      `${path.basename(sourceData.title, ".pdf")}_part${i + 1
                      }.pdf`,
                    );
                    await fs.writeFile(tempFilePath, pdfBytes);
                    const uploadResult = await fileManager.uploadFile(
                      tempFilePath,
                      {
                        mimeType: "application/pdf",
                        displayName: `${sourceData.title}_part${i + 1}`,
                      },
                    );
                    await waitForFileActive(fileManager, uploadResult.file.name);
                    mediaParts.push({
                      media: {
                        contentType: "application/pdf",
                        url: uploadResult.file.uri,
                      },
                    });
                  }
                } else {
                  logger.info(
                    `[${queueId}] Processing non-PDF file source: ${sourceId}`,
                  );
                  const file = bucket.file(sourceData.storagePath);
                  const tempFilePath = path.join(os.tmpdir(), sourceData.title);
                  await file.download({ destination: tempFilePath });
                  const uploadResult = await fileManager.uploadFile(
                    tempFilePath,
                    {
                      mimeType: mimeTypeForRequest,
                      displayName: sourceData.title,
                    },
                  );
                  await waitForFileActive(fileManager, uploadResult.file.name);
                  mediaParts.push({
                    media: {
                      contentType: mimeTypeForRequest,
                      url: uploadResult.file.uri,
                    },
                  });
                }
              } else if (sourceData.content) {
                logger.info(
                  `[${queueId}] Source ${sourceId} has inline content.`,
                );
                const contentString = `Content:\n${sourceData.content}\n`;
                sourceStringForPrompt += contentString;
                sourceStringForLogging += contentString;
              }
            }
            sourceStringForPrompt += "--- Source End ---\n";
            sourceStringForLogging += "--- Source End ---\n";
            contextContent += sourceStringForPrompt;

            logger.info(`[${queueId}] Finished processing source ${sourceId}.`);
          }
        }
      }
      logger.info(`[${queueId}] Finished fetching and processing all sources.`);

      // 3. Render the prompt template
      logger.info(`[${queueId}] Rendering prompt template.`);
      const renderedPrompt = mustache.render(artifactPromptData.prompt, {
        projectId,
        contextContent,
        tags: Array.from(allTags).join(", "),
      });
      const finalPrompt = [...mediaParts, { text: renderedPrompt }];
      logger.info(`[${queueId}] Prompt template rendered successfully.`);

      // 4. Call the AI model
      logger.info(`[${queueId}] Calling AI model...`);
      const result = await ai.generate({
        prompt: finalPrompt,
        model: googleAI.model(artifactPromptData.model || "gemini-2.5-pro"),
        config: { temperature: artifactPromptData.temperature || 0.7 },
        output: { schema: AIResponseSchema },
      });
      logger.info(`[${queueId}] AI model call completed.`);

      const aiResponse = result.output;
      if (!aiResponse || !aiResponse.parts || aiResponse.parts.length === 0) {
        throw new Error("Invalid or empty response from AI.");
      }
      const artifactPart = aiResponse.parts[0];
      logger.info(`[${queueId}] Received valid response from AI.`);

      // 5. Save the generated artifact and handle tags
      logger.info(`[${queueId}] Saving generated artifact.`);
      const newArtifactRef = db.collection("Projects").doc(projectId)
        .collection("Artifacts").doc();
      const tagsRef = db.collection("Projects").doc(projectId).collection(
        "Tags",
      );
      const batch = db.batch();

      mustache.escape = (text) => text; // Prevent HTML escaping

      const artifactContent = artifactPart.content || "";
      const mustacheView: { [key: string]: string } = {};
      const finalPublicUrls: string[] = [];

      // Find which embeddable sources are used in this artifact by checking for the source UID.
      const uidsFound = new Set<string>();
      for (const uid of publicUrlDetailsMap.keys()) {
        if (artifactContent.includes(uid)) {
          uidsFound.add(uid);
        }
      }

      // For each used source, create a unique public copy and URL for this artifact.
      if (uidsFound.size > 0) {
        logger.info(
          `[${queueId}] Found ${uidsFound.size} embeddable sources in artifact.`,
        );
        for (const uid of uidsFound) {
          const details = publicUrlDetailsMap.get(uid)!;
          try {
            // Generate a NEW unique path for each source for THIS artifact
            const extension = path.extname(details.originalStoragePath) ||
              ".mp4";
            const randomFileName = `${uuidv4()}${extension}`;
            const newPublicStoragePath =
              `projects/${projectId}/public/${details.sourceId}/${randomFileName}`;
            const newPublicUrl =
              `https://storage.googleapis.com/${bucket.name}/${newPublicStoragePath}`;

            const originalFile = bucket.file(details.originalStoragePath);
            const publicFile = bucket.file(newPublicStoragePath);
            const [exists] = await originalFile.exists();

            if (exists) {
              await originalFile.copy(publicFile);
              await publicFile.makePublic();
              // The key in the template is '--uid--', so that's what we use in the view.
              mustacheView[`${uid}`] = newPublicUrl;
              finalPublicUrls.push(newPublicUrl);
              logger.info(
                `[${queueId}] Copied ${details.originalStoragePath} to unique location ${newPublicStoragePath} for artifact.`,
              );
            } else {
              logger.warn(
                `[${queueId}] Original file ${details.originalStoragePath} not found for copying for UID ${uid}.`,
              );
            }
          } catch (copyError) {
            logger.error(
              `[${queueId}] Failed to copy source file for public URL from UID ${uid} for artifact.`,
              {
                error: copyError,
                details,
              },
            );
          }
        }
      }

      logger.info(
        `[${queueId}] Mustache view for artifact:`,
        { mustacheView, artifactContent },
      );
      const dataWithProxy = new Proxy(mustacheView, {
        // The 'has' trap intercepts 'in' operator checks.
        // By always returning true, we trick Mustache into thinking every
        // property exists, which forces it to call our 'get' trap below.
        has: function (target, prop) {
          return true;
        },

        // The 'get' trap is fired whenever a property's value is requested.
        get: function (target, prop) {
          // First, we check if the property exists on the original data object.
          if (Reflect.has(target, prop)) {
            // If it exists, we return its value as normal.
            return Reflect.get(target, prop);
          }

          // If the property does NOT exist, we construct and return
          // the original Mustache tag as a string.
          return `{{${String(prop)}}}`;
        },
      });
      const finalContent = mustache.render(
        artifactContent,
        dataWithProxy,
      );

      const artifactTags = artifactPart.tags || [];
      if (artifactTags.length > 0) {
        logger.info(
          `[${queueId}] Processing ${artifactTags.length} tags for the new artifact.`,
        );
        for (const tagName of artifactTags) {
          // Sanitize the tag name to create a valid Firestore document ID
          // by replacing forward slashes, which are not allowed in document IDs.
          const tagId = tagName.replace(/\//g, "-");
          const tagRef = tagsRef.doc(tagId);
          batch.set(tagRef, {
            name: tagName, // Store the original, unsanitized name for display
            createdAt: FieldValue.serverTimestamp(),
          }, { merge: true });
        }
      }

      // Determine visibility scope based on user role
      let visibilityScope = "member";
      try {
        const memberDoc = await db.collection("Projects").doc(projectId).collection("Members").doc(uid).get();
        const role = memberDoc.data()?.role;
        if (role === "chatonly") {
          visibilityScope = "chat_only";
        }
      } catch (e) {
        logger.warn(`[${queueId}] Failed to fetch member role for visibility scope, defaulting to 'member'.`, e);
      }

      batch.set(newArtifactRef, {
        name: artifactPart.name || "Untitled Artifact",
        description: artifactPart.description || "",
        content: finalContent,
        tags: artifactTags,
        usedSourceUrls: finalPublicUrls,
        color: artifactPromptData.color,
        icon: artifactPromptData.icon,
        privacy: "public",
        visibility_scope: visibilityScope,
        projectId: projectId,
        metadata: {
          createdBy: uid,
          createdAt: FieldValue.serverTimestamp(),
          generatedByPrompt: promptId,
        },
      });
      logger.info(`[${queueId}] Artifact data prepared for batch write.`);

      // 6. Delete the queue item on success
      logger.info(`[${queueId}] Deleting queue item.`);
      batch.delete(queueSnapshot.ref);

      await batch.commit();
      logger.info(
        `[${queueId}] Batch commit successful. Artifact created and queue item deleted.`,
      );

      // 7. Consume credits
      logger.info(`[${queueId}] Consuming credits.`);
      const projectDoc = await db.collection("Projects").doc(projectId).get();
      const organizationId = projectDoc.data()?.organizationId;
      if (organizationId) {
        await consumeCredits({
          projectId,
          organizationId,
          actorUserId: uid,
          action: "ARTIFACT_GENERATION",
          model: artifactPromptData.model || "gemini-2.5-pro",
          tokenUsage: {
            inputTokens: result.usage?.inputTokens ?? 0,
            outputTokens: result.usage?.outputTokens ?? 0,
          },
          context: {
            promptId: promptId,
            artifactId: newArtifactRef.id,
          },
        });
        logger.info(`[${queueId}] Credits consumed successfully.`);
      }

      logger.info(
        `[${queueId}] Successfully generated artifact ${newArtifactRef.id} from queue item.`,
      );
    } catch (error) {
      const logPayload: {
        queueData: any;
        error?: any;
        errorMessage?: string;
        errorStack?: string;
      } = { queueData };
      if (error instanceof Error) {
        logPayload.errorMessage = error.message;
        logPayload.errorStack = error.stack;
      } else {
        logPayload.error = error;
      }
      logger.error(
        `[${queueId}] Error processing artifact queue item for project ${projectId}`,
        logPayload,
      );
      await queueSnapshot.ref.update({
        status: "failed",
        error: error instanceof Error ? error.message : String(error),
      });
    }
  },
);
