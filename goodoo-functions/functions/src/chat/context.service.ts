/**
 * Service for fetching and processing context from various sources.
 */

import * as logger from "firebase-functions/logger";
import { getStorageInstance } from "../utils/firebaseAdmin";
import { v4 as uuidv4 } from "uuid";
import path from "path";
import * as os from "os";
import * as fs from "fs/promises";
import { GoogleAIFileManager } from "@google/generative-ai/server";
import { waitForFileActive } from "./chat.utils";
import { defineSecret } from "firebase-functions/params";
import { genkit } from "genkit";
import { googleAI } from "@genkit-ai/googleai";
import { defineFirestoreRetriever } from "@genkit-ai/firebase";

const apiKey = defineSecret("GENKIT_API_KEY");

function getGenkitInstance() {
  return genkit({
    plugins: [
      googleAI({
        apiKey: apiKey.value(),
      }),
    ],
  });
}

interface ContextResult {
  contextContent: string;
  mediaParts: any[];
  publicUrlDetailsMap: Map<string, any>;
}

/**
 * Fetches and processes context from sources and tags.
 * @param db The Firestore instance.
 * @param projectId The ID of the project.
 * @param messageData The data of the current message.
 * @returns An object containing the processed context.
 */
export async function processContext(
  db: FirebaseFirestore.Firestore,
  projectId: string,
  messageData: FirebaseFirestore.DocumentData,
): Promise<ContextResult> {
  const ai = getGenkitInstance();

  // Fetch RAG configuration
  const ragConfigDoc = await db.collection("Configuration").doc("RAG").get();
  const ragConfig = ragConfigDoc.data() || {};

  const embedder = ragConfig["chat.embedder"] || "text-embedding-004";
  const distanceThreshold = ragConfig["chat.distanceThreshold"] || 0.6;
  const distanceMeasure = ragConfig["chat.distanceMeasure"] || "COSINE";

  const goodoRetriever = defineFirestoreRetriever(ai, {
    name: "goodo-rag-retriever",
    firestore: db,
    collection: "RagIndex",
    contentField: "content",
    vectorField: "embedding",
    embedder: googleAI.embedder(embedder),
    distanceThreshold: distanceThreshold,
    distanceMeasure: distanceMeasure,
  });

  const trace = `[${messageData.chatId}/${messageData.messageId}]`;
  logger.info(`${trace} Fetching and processing context.`);

  let contextContent = "";
  const mediaParts: any[] = [];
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

  // Get source IDs from manually attached context
  const sourceIdsFromContext = new Set<string>(messageData.context || []);
  logger.info(
    `${trace} Found ${sourceIdsFromContext.size} sources from context.`,
  );

  // Get source IDs from tags
  let sourceIdsFromTags: string[] = [];
  if (
    messageData.tags && Array.isArray(messageData.tags) &&
    messageData.tags.length > 0
  ) {
    logger.info(
      `${trace} Found ${messageData.tags.length} tags. Fetching sources from tags.`,
    );
    const tagQueries = messageData.tags.map((tagId: string) =>
      sourcesRef.where("tags", "array-contains", tagId).get()
    );

    const querySnapshots = await Promise.all(tagQueries);
    for (const snapshot of querySnapshots) {
      snapshot.forEach((doc) => {
        sourceIdsFromTags.push(doc.id);
      });
    }
    logger.info(
      `${trace} Found ${sourceIdsFromTags.length} sources from tags.`,
    );
  }

  // Combine and deduplicate source IDs
  const combinedSourceIds = [
    ...new Set([...Array.from(sourceIdsFromContext), ...sourceIdsFromTags]),
  ];
  logger.info(
    `${trace} Total unique sources to process: ${combinedSourceIds.length}.`,
  );

  if (combinedSourceIds.length > 0) {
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
    const allowedMimeTypes = new Set([
      "application/pdf",
      "image/png",
      "image/jpeg",
      "image/webp",
      "audio/wav",
      "audio/mp3",
      "audio/mpeg",
      "audio/aac",
      "audio/x-aac",
      "audio/flac",
      "audio/ogg",
      "audio/m4a",
      "audio/mpga",
      "audio/mp4",
      "audio/opus",
      "audio/pcm",
      "audio/webm",
      "video/mp4",
      "video/mpeg",
      "video/quicktime",
      "video/x-msvideo",
      "video/x-flv",
      "video/x-ms-wmv",
      "video/webm",
      "video/3gpp",
      "video/mpegps",
      ...textLikeMimeTypes,
    ]);
    const fileManager = new GoogleAIFileManager(apiKey.value());

    for (const sourceId of combinedSourceIds) {
      logger.info(`${trace} Processing source: ${sourceId}`);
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
            const sourceUid = `source_${
              uuidv4().replace(/-/g, "").substring(0, 12)
            }`;
            embeddablePlaceholder = `{{${sourceUid}}}`;

            publicUrlDetailsMap.set(sourceUid, {
              sourceId,
              originalStoragePath,
            });
          }

          let sourceString = `--- Source Start ---
`;
          sourceString += `ID: ${sourceId}
`;
          if (embeddablePlaceholder) {
            sourceString +=
              `Embeddable Content Variable(insert as it is): ${embeddablePlaceholder}
`;
          }
          sourceString += `Title: ${sourceData.title || "N/A"}
`;
          sourceString += `Type: ${sourceData.type || "N/A"}
`;
          if (sourceData.type === "youtube" && sourceData.url) {
            sourceString += `URL: ${sourceData.url}\n`;
          }
          sourceString += `Description: ${sourceData.description || "N/A"}
`;
          if (sourceData.tags && sourceData.tags.length > 0) {
            sourceString += `Tags: ${sourceData.tags.join(", ")}
`;
          }
          if (sourceData.metadata?.createdAt) {
            sourceString +=
              `CreatedAt: ${sourceData.metadata.createdAt.toDate().toISOString()}
`;
          }

          const isManuallyAttached = sourceIdsFromContext.has(sourceId);

          const ragIsEnabled = ragConfig["chat.enabled"] === true;
          if (ragIsEnabled && isManuallyAttached && sourceData.isIndexedForRag === true) {
            logger.info(
              `[${sourceId}] Source is indexed for RAG. Performing retrieval.`,
            );
            const userQuery = messageData.parts.map((p: any) => p.content).join(
              " ",
            );
            logger.info(
              `[${sourceId}] Performing RAG retrieval with user query.`,
              { userQuery: userQuery.substring(0, 150) + "..." },
            );

            const retrieveOptions = {
              where: { sourceId },
              limit: 100,
            };
            logger.info(`[${sourceId}] Retriever options:`, {
              options: retrieveOptions,
            });

            const ragResult = await ai.retrieve({
              retriever: goodoRetriever,
              query: userQuery,
              options: retrieveOptions,
            });

            logger.info(
              `[${sourceId}] RAG retrieval returned ${ragResult.length} documents.`,
            );

            if (ragResult.length > 0) {
              const ragContent = ragResult.map((doc: any) =>
                doc.content[0].text
              ).join("\n\n---\n\n");
              logger.debug(`[${sourceId}] Retrieved RAG content preview:`, {
                content: ragContent.substring(0, 500) + "...",
              });
              sourceString +=
                `Content:\n[This is a summary of the most relevant parts of the source for your query.]\n${ragContent}\n`;
            } else {
              logger.info(
                `[${sourceId}] RAG retrieval returned no documents. Falling back to full transcription.`,
              );
              let transcriptionEntries: any[] = [];
              if (sourceData.version_transcriptions === 2) {
                const tSnapshot = await sourceDoc.ref.collection(
                  "Transcriptions",
                ).orderBy("timestamp_seconds").get();
                if (!tSnapshot.empty) {
                  transcriptionEntries = tSnapshot.docs.map((d) => d.data());
                }
              } else if (sourceData.transcription) {
                transcriptionEntries = sourceData.transcription;
              }

              if (transcriptionEntries.length > 0) {
                const formattedTranscription = transcriptionEntries.map((
                  t: any,
                ) =>
                  `[${t.timestamp}] ${
                    t.speaker ? t.speaker + ": " : ""
                  }${t.content}`
                ).join("\n");
                sourceString += `Content:\n${formattedTranscription}\n`;
              } else {
                sourceString += `Content:\n[No transcription available.]\n`;
              }
            }
          } else {
            logger.info(
              `[${sourceId}] Source not indexed for RAG or not manually attached. Using full content.`,
            );
            const mediaTypesToUseTranscription = new Set([
              "audio",
              "video",
              "meeting",
              "recording",
            ]);

            if (mediaTypesToUseTranscription.has(sourceData.type)) {
              let transcriptionEntries: any[] = [];
              if (sourceData.version_transcriptions === 2) {
                const tSnapshot = await sourceDoc.ref.collection(
                  "Transcriptions",
                ).orderBy("timestamp_seconds").get();
                if (!tSnapshot.empty) {
                  transcriptionEntries = tSnapshot.docs.map((d) => d.data());
                }
              } else if (sourceData.transcription) {
                transcriptionEntries = sourceData.transcription;
              }

              if (transcriptionEntries.length > 0) {
                const formattedTranscription = transcriptionEntries.map((
                  t: any,
                ) =>
                  `[${t.timestamp}] ${
                    t.speaker ? t.speaker + ": " : ""
                  }${t.content}`
                ).join("\n");
                sourceString += `Content:\n${formattedTranscription}\n`;
              } else {
                sourceString += `Content:\n[No transcription available.]\n`;
              }
            } else if (sourceData.content) {
              sourceString += `Content:\n${sourceData.content}\n`;
            } else if (sourceData.storagePath && sourceData.contentType) {
              if (!allowedMimeTypes.has(sourceData.contentType)) {
                logger.warn(
                  `${trace} Unsupported file type for source ${sourceId}: ${sourceData.contentType}. Skipping file content.`,
                );
              } else {
                const mimeTypeForRequest =
                  textLikeMimeTypes.has(sourceData.contentType)
                    ? "text/plain"
                    : sourceData.contentType;
                if (sourceData.contentType === "application/pdf") {
                  type PDFPage = import("pdf-lib").PDFPage;
                  const { PDFDocument } = require("pdf-lib");
                  const file = bucket.file(sourceData.storagePath);
                  const [fileBuffer] = await file.download();

                  const pdfDoc = await PDFDocument.load(fileBuffer);
                  const pageCount = pdfDoc.getPageCount();
                  const numParts = Math.min(Math.ceil(pageCount / 500), 3);

                  for (let i = 0; i < numParts; i++) {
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
                    copiedPages.forEach((page: PDFPage) =>
                      subDoc.addPage(page)
                    );

                    const pdfBytes = await subDoc.save();
                    const tempFilePath = path.join(
                      os.tmpdir(),
                      `${path.basename(sourceData.title, ".pdf")}_part${
                        i + 1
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
                    await waitForFileActive(
                      fileManager,
                      uploadResult.file.name,
                    );
                    mediaParts.push({
                      media: {
                        contentType: "application/pdf",
                        url: uploadResult.file.uri,
                      },
                    });
                  }
                } else {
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
              }
            }
          }

          sourceString += `--- Source End ---
`;
          contextContent += sourceString + "\n";
        }
      }
    }
  }
  logger.info(`${trace} Finished processing context.`);
  return { contextContent, mediaParts, publicUrlDetailsMap };
}
