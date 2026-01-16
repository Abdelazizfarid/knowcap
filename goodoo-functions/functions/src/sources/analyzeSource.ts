import { onMessagePublished } from "firebase-functions/v2/pubsub";
import * as logger from "firebase-functions/logger";
import {
  getFirestoreInstance,
  getStorageInstance,
} from "../utils/firebaseAdmin";
import { GoogleAIFileManager } from "@google/generative-ai/server";
import * as os from "os";
import * as fs from "fs/promises";
import path from "path";
import { FieldValue } from "firebase-admin/firestore";
import puppeteer from "puppeteer-core";
import chromium from "@sparticuz/chromium";
import { genkit, z } from "genkit";
import { googleAI } from "@genkit-ai/googleai";
import { defineSecret } from "firebase-functions/params";
import { getPrompt } from "../prompts/promptManager";
import { consumeCredits } from "../utils/consumeCredits";

const apiKey = defineSecret("GENKIT_API_KEY");
const ANALYSIS_TOPIC = "source-analysis-queue";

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
  tags: z
    .array(z.string())
    .optional()
    .describe(
      "A list of relevant tags for this content. Use existing tags if possible.",
    ),
});

const MediaAnalysisSchema = z.object({
  title: z
    .string()
    .describe(
      "A short, concise title for the content based on its transcription.",
    ),
  description: z
    .string()
    .describe(
      "A brief summary of the content based on its transcription.",
    ),
  tags: z
    .array(z.string())
    .optional()
    .describe(
      "A list of relevant tags for this content. Use existing tags if possible.",
    ),
  transcript: z
    .array(
      z.object({
        content: z.string().describe("The transcribed text."),
        timestamp: z
          .string()
          .describe(
            "Timestamp in MM:SS format from the start of the media.",
          ),
        type: z
          .enum(["visual", "audio"])
          .describe(
            "Type of event. 'audio' for speech, 'visual' for visual.",
          ),
        speaker: z.string().optional().describe(
          "The speaker, if identifiable.",
        ),
      }),
    )
    .describe("Array of transcript entries in chronological order."),
});

async function analyzeTextContent(
  ai: any,
  googleAIObj: typeof googleAI,
  content: string,
  existingTags: string,
) {
  const { prompt, model, temperature } = await getPrompt(
    "analyzing-text-for-summary",
    {
      text_content: content,
      existing_tags: existingTags,
    },
  );

  const result = await ai.generate({
    prompt,
    model: googleAIObj.model(model.modelId),
    config: { temperature },
    output: { schema: SummaryResponseSchema },
  });

  const summary = result.output;

  if (!summary) {
    throw new Error("Failed to generate summary from AI.");
  }

  return { ...summary, usage: result.usage, model };
}

async function analyzeYoutubeUrl(
  ai: any,
  googleAIObj: typeof googleAI,
  url: string,
  existingTags: string,
) {
  const { prompt, model, temperature } = await getPrompt(
    "analyzing-media-for-transcription",
    {
      previous_transcription: "",
      existing_tags: existingTags,
    },
  );

  const result = await ai.generate({
    prompt: [{ text: prompt }, {
      media: { url: url, contentType: "video/mp4" },
    }],
    model: googleAIObj.model(model.modelId),
    config: { temperature },
    output: { schema: MediaAnalysisSchema },
  });

  const analysis = result.output;

  if (!analysis) {
    throw new Error("Failed to generate analysis from AI.");
  }

  return {
    title: analysis.title,
    description: analysis.description,
    transcription: analysis.transcript,
    tags: analysis.tags,
    usage: result.usage,
    model,
  };
}

async function waitForFileActive(
  fileManager: GoogleAIFileManager,
  fileName: string,
): Promise<any> {
  const MAX_RETRIES = 1000;
  const RETRY_DELAY_MS = 5000; // 5 seconds

  for (let i = 0; i < MAX_RETRIES; i++) {
    const file = await fileManager.getFile(fileName);
    logger.info(`File ${fileName} state: ${file.state}`);

    if (file.state === "ACTIVE") {
      return file;
    } else if (file.state === "FAILED") {
      throw new Error(`File ${fileName} processing failed.`);
    }

    await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
  }

  throw new Error(`File ${fileName} did not become active in time.`);
}

export const analyzeSource = onMessagePublished(
  {
    topic: ANALYSIS_TOPIC,
    secrets: [apiKey],
    memory: "1GiB",
    timeoutSeconds: 300,
  },
  async (event) => {
    const { projectId, sourceId } = event.data.message.json;

    if (!projectId || !sourceId) {
      logger.error("Invalid Pub/Sub message for source analysis", {
        message: event.data.message.json,
      });
      return;
    }

    const db = getFirestoreInstance();
    const sourceRef = db.collection("Projects").doc(projectId).collection(
      "Sources",
    ).doc(sourceId);

    try {
      const sourceSnapshot = await sourceRef.get();
      if (!sourceSnapshot.exists) {
        throw new Error(`Source document ${sourceId} not found.`);
      }

      const sourceData = sourceSnapshot.data();
      if (!sourceData || sourceData.status !== "analyzing") {
        logger.info(
          `Source ${sourceId} is not in 'analyzing' state. Current status: ${sourceData?.status}. Skipping.`,
        );
        return;
      }

      const type = sourceData.type;
      const createdBy = sourceData.metadata.createdBy;
      const ai = getGenkitInstance();
      let analysisResult;

      const tagsSnapshot = await db.collection("Projects").doc(projectId)
        .collection("Tags").get();
      const existingTags = tagsSnapshot.docs.map((doc) => doc.id).join(", ");

      if (type === "url" || type === "youtube") {
        const url = sourceData.url;
        if (type === "youtube") {
          analysisResult = await analyzeYoutubeUrl(
            ai,
            googleAI,
            url,
            existingTags,
          );
        } else {
          let browser;
          try {
            browser = await puppeteer.launch({
              args: chromium.args,
              defaultViewport: chromium.defaultViewport,
              executablePath: await chromium.executablePath(),
              headless: chromium.headless,
            });
            const page = await browser.newPage();
            await page.goto(url, {
              waitUntil: "networkidle2",
              timeout: 120000,
            });
            const content = await page.evaluate(() => document.body.innerText);
            analysisResult = await analyzeTextContent(
              ai,
              googleAI,
              content,
              existingTags,
            );
            (analysisResult as any).content = content;
          } finally {
            if (browser) await browser.close();
          }
        }
      } else if (type === "text") {
        const content = sourceData.content;
        if (!content) {
          throw new Error(
            `Source ${sourceId} is of type 'text' but has no content.`,
          );
        }
        analysisResult = await analyzeTextContent(
          ai,
          googleAI,
          content,
          existingTags,
        );
      } else { // Handles all file-based sources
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

        if (!allowedMimeTypes.has(sourceData.contentType)) {
          throw new Error(`Unsupported file type: ${sourceData.contentType}`);
        }

        const fileManager = new GoogleAIFileManager(apiKey.value());
        const uploadedFileParts: any[] = [];
        const tempFilePaths: string[] = [];

        try {
          if (sourceData.contentType === "application/pdf") {
            type PDFPage = import("pdf-lib").PDFPage;
            const { PDFDocument } = require("pdf-lib");
            const bucket = getStorageInstance().bucket();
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
                Array.from({ length: endIndex - startIndex }, (_, k) =>
                  startIndex + k),
              );
              copiedPages.forEach((page: PDFPage) => subDoc.addPage(page));
              const pdfBytes = await subDoc.save();
              const tempFilePath = path.join(
                os.tmpdir(),
                `${path.basename(sourceData.title, ".pdf")}_part${i + 1}.pdf`,
              );
              await fs.writeFile(tempFilePath, pdfBytes);
              tempFilePaths.push(tempFilePath);
              const uploadResult = await fileManager.uploadFile(tempFilePath, {
                mimeType: "application/pdf",
                displayName: `${sourceData.title}_part${i + 1}`,
              });
              await waitForFileActive(fileManager, uploadResult.file.name);
              uploadedFileParts.push({
                uploadResult,
                mimeTypeForRequest: "application/pdf",
              });
            }
          } else {
            const bucket = getStorageInstance().bucket();
            const file = bucket.file(sourceData.storagePath);
            const tempFilePath = path.join(os.tmpdir(), sourceData.title);
            await file.download({ destination: tempFilePath });
            tempFilePaths.push(tempFilePath);
            const mimeTypeForRequest =
              textLikeMimeTypes.has(sourceData.contentType)
                ? "text/plain"
                : sourceData.contentType;
            const uploadResult = await fileManager.uploadFile(tempFilePath, {
              mimeType: mimeTypeForRequest,
              displayName: sourceData.title,
            });
            await waitForFileActive(fileManager, uploadResult.file.name);
            uploadedFileParts.push({ uploadResult, mimeTypeForRequest });
          }

          const mediaParts = uploadedFileParts.map((part) => ({
            media: {
              contentType: part.mimeTypeForRequest,
              url: part.uploadResult.file.uri,
            },
          }));

          if (type === "audio" || type === "video") {
            const { prompt, model, temperature } = await getPrompt(
              "analyzing-media-for-transcription",
              { previous_transcription: "", existing_tags: existingTags },
            );
            const result = await ai.generate({
              prompt: [{ text: prompt }, ...mediaParts],
              model: googleAI.model(model.modelId),
              config: { temperature },
              output: { schema: MediaAnalysisSchema },
            });
            const analysis = result.output;
            if (!analysis) {
              throw new Error("Failed to generate analysis from AI.");
            }
            analysisResult = { ...analysis, usage: result.usage, model };
          } else {
            let promptName = "analyzing-text-for-summary";
            let promptVariables: Record<string, any> = {
              text_content: "",
              existing_tags: existingTags,
            };
            if (sourceData.contentType === "application/pdf") {
              promptName = "analyzing-pdf-for-summary";
              promptVariables = { existing_tags: existingTags };
            } else if (type === "image") {
              promptName = "analyzing-image-for-summary";
              promptVariables = { existing_tags: existingTags };
            }
            const { prompt, model, temperature } = await getPrompt(
              promptName,
              promptVariables,
            );
            const result = await ai.generate({
              prompt: [{ text: prompt }, ...mediaParts],
              model: googleAI.model(model.modelId),
              config: { temperature },
              output: { schema: SummaryResponseSchema },
            });
            analysisResult = { ...result.output, usage: result.usage, model };
          }
        } finally {
          for (const tempFilePath of tempFilePaths) {
            await fs.unlink(tempFilePath).catch((err) =>
              logger.error(`Failed to delete temp file ${tempFilePath}`, err)
            );
          }
          for (const part of uploadedFileParts) {
            await fileManager.deleteFile(part.uploadResult.file.name).catch((
              err,
            ) =>
              logger.error(
                `Failed to delete uploaded file ${part.uploadResult.file.name}`,
                err,
              )
            );
          }
        }
      }

      const projectDoc = await db.collection("Projects").doc(projectId).get();
      const organizationId = projectDoc.data()?.organizationId;

      if (organizationId) {
        await consumeCredits({
          projectId,
          organizationId,
          actorUserId: createdBy,
          action: "SOURCE_ANALYSIS",
          model: analysisResult.model,
          tokenUsage: {
            inputTokens: analysisResult.usage?.inputTokens ?? 0,
            outputTokens: analysisResult.usage?.outputTokens ?? 0,
          },
          context: { sourceId, sourceType: type },
        });
      } else {
        logger.error(
          `Project ${projectId} has no organization. Could not consume credits.`,
        );
      }

      const batch = db.batch();
      const tagsRef = db.collection("Projects").doc(projectId).collection(
        "Tags",
      );
      const sourceTags = analysisResult.tags || [];
      if (sourceTags.length > 0) {
        for (const tagName of sourceTags) {
          const tagId = tagName.replace(/\//g, "-");
          const tagRef = tagsRef.doc(tagId);
          batch.set(tagRef, {
            name: tagName,
            createdAt: FieldValue.serverTimestamp(),
          }, { merge: true });
        }
      }

      const updateData: any = {
        title: analysisResult.title,
        description: analysisResult.description,
        tags: sourceTags,
        status: "completed",
        "metadata.updatedAt": FieldValue.serverTimestamp(),
      };
      if (analysisResult.transcription || analysisResult.transcript) {
        updateData.transcription = analysisResult.transcription ??
          analysisResult.transcript;
      }
      if ((analysisResult as any).content) {
        updateData.content = (analysisResult as any).content;
      }

      // Remove transcribing flag for audio/video sources when transcription is complete
      if (type === "audio" || type === "video") {
        updateData.transcribing = FieldValue.delete();
      }

      batch.update(sourceRef, updateData);
      await batch.commit();

      logger.info(`Successfully analyzed and updated source ${sourceId}.`);
    } catch (error) {
      logger.error(`Error analyzing source ${sourceId}:`, error);
      await sourceRef.update({
        status: "failed",
        error: error instanceof Error ? error.message : "Unknown error",
        "metadata.updatedAt": FieldValue.serverTimestamp(),
      });
    }
  },
);
