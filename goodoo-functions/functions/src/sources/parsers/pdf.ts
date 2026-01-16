import { getPrompt } from "../../prompts/promptManager";
import { getStorageInstance } from "../../utils/firebaseAdmin";
import { z } from "genkit";
import { googleAI } from "@genkit-ai/googleai";
import sharp from "sharp";
import { logger } from "firebase-functions/v2";
import puppeteer from "puppeteer-core";
import chromium from "@sparticuz/chromium";
import path from "path";

// --- CDN URLs for a stable version of pdf.js ---
const PDFJS_LIB_URL = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js";
const PDFJS_WORKER_URL = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";

// --- Zod Schema for AI Response ---
const SummaryResponseSchema = z.object({
  title: z
    .string()
    .describe("A short, concise title for the document's content."),
  description: z
    .string()
    .describe("A brief summary of the document's content."),
  tags: z
    .array(z.string())
    .optional()
    .describe(
      "A list of relevant tags for this content. Use existing tags if possible.",
    ),
});

// --- Helper to download file from Storage ---
async function downloadFile(filePath: string): Promise<Buffer> {
  const bucket = getStorageInstance().bucket();
  const file = bucket.file(filePath);
  const [buffer] = await file.download();
  return buffer;
}

// --- Main PDF Parser Function using Puppeteer and CDN ---
export async function parsePdf(
  ai: any,
  googleAIObj: typeof googleAI,
  filePath: string,
  fileType: string,
  contentType: string,
  existingTags: string,
): Promise<{
  title: string;
  description: string;
  tags?: string[];
  usage: { inputTokens: number; outputTokens: number };
}> {
  const fileBuffer = await downloadFile(filePath);
  const promptParts: any[] = [];
  const TEN_MB = 10 * 1024 * 1024;
  const sourceId = path.basename(path.dirname(filePath));
  const bucket = getStorageInstance().bucket();

  let browser;
  try {
    // 1. Launch Puppeteer
    browser = await puppeteer.launch({
      args: chromium.args,
      defaultViewport: chromium.defaultViewport,
      executablePath: await chromium.executablePath(),
      headless: chromium.headless,
    });
    const page = await browser.newPage();

    // 2. Inject pdf.js library from CDN
    await page.addScriptTag({ url: PDFJS_LIB_URL });

    // Set worker source from CDN
    await page.evaluate((workerUrl) => {
      (window as any).pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;
    }, PDFJS_WORKER_URL);

    const pdfDataBase64 = fileBuffer.toString("base64");

    // 3. Execute script in the browser to render pages
    const pageImagesBase64 = await page.evaluate(async (data) => {
      const pdfjsLib = (window as any).pdfjsLib;
      const pdfData = atob(data);
      const pdfDocument = await pdfjsLib.getDocument({ data: pdfData }).promise;
      const images: string[] = [];

      for (let i = 1; i <= pdfDocument.numPages; i++) {
        const pdfPage = await pdfDocument.getPage(i);
        const viewport = pdfPage.getViewport({ scale: 2.0 });
        const canvas = document.createElement("canvas");
        const context = canvas.getContext("2d");
        canvas.height = viewport.height;
        canvas.width = viewport.width;

        if (context) {
          await pdfPage.render({ canvasContext: context, viewport }).promise;
          images.push(canvas.toDataURL("image/jpeg", 0.95));
        }
      }
      return images;
    }, pdfDataBase64);

    // 4. Process each base64 image: upload to storage and get signed URL
    for (let i = 0; i < pageImagesBase64.length; i++) {
      const base64Data = pageImagesBase64[i].split(",")[1];
      let processedBuffer: Buffer = Buffer.from(base64Data, "base64");

      if (processedBuffer.length > TEN_MB) {
        logger.info(`Page ${i + 1} is larger than 10MB, compressing...`);
        processedBuffer = await sharp(processedBuffer)
          .resize({ width: 2000, fit: "inside", withoutEnlargement: true })
          .jpeg({ quality: 80 })
          .toBuffer();
      }

      if (processedBuffer.length > TEN_MB) {
        logger.warn(`Page ${i + 1} is still over 10MB after compression. Skipping.`);
        continue;
      }

      // Upload to storage
      const imagePath = `pdfs/${sourceId}/part_${i + 1}.jpg`;
      const file = bucket.file(imagePath);
      await file.save(processedBuffer, { contentType: "image/jpeg" });

      // Get signed URL
      const [signedUrl] = await file.getSignedUrl({
        action: "read",
        expires: Date.now() + 15 * 60 * 1000, // 15 minutes
      });

      promptParts.push({
        media: {
          url: signedUrl,
          contentType: "image/jpeg",
        },
      });
    }
  } finally {
    if (browser) {
      await browser.close();
    }
  }

  if (promptParts.length === 0) {
    throw new Error("PDF could not be processed into images, or all pages were too large.");
  }

  // 5. Call Genkit
  const { prompt, model, temperature } = await getPrompt(
    "analyzing-image-collection-for-summary",
    { existing_tags: existingTags },
  );
  promptParts.push({ text: prompt });

  const result = await ai.generate({
    prompt: promptParts,
    model: googleAIObj.model(model.modelId),
    config: { temperature },
    output: { schema: SummaryResponseSchema },
  });

  const summary = result.output;

  if (!summary) {
    throw new Error("Failed to generate summary from AI for the PDF images.");
  }

  return { ...summary, usage: result.usage };
}