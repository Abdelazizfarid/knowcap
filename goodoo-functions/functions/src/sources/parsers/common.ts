import { getPrompt } from "../../prompts/promptManager";
import { getStorageInstance } from "../../utils/firebaseAdmin";
import { z } from "genkit";
import { googleAI } from "@genkit-ai/googleai";
import mammoth from "mammoth";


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

async function analyzeTextContent(
  ai: any,
  googleAIObj: typeof googleAI,
  textContent: string,
  existingTags: string,
): Promise<{
  title: string;
  description: string;
  tags?: string[];
  usage: { inputTokens: number; outputTokens: number };
}> {
  const { prompt, model, temperature } = await getPrompt(
    "analyzing-text-for-summary",
    {
      text_content: textContent,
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

  return { ...summary, usage: result.usage };
}

async function downloadFile(filePath: string): Promise<Buffer> {
  const bucket = getStorageInstance().bucket();
  const file = bucket.file(filePath);
  const [buffer] = await file.download();
  return buffer;
}



export async function parseWord(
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
  const { value } = await mammoth.extractRawText({ buffer: fileBuffer });
  return analyzeTextContent(ai, googleAIObj, value, existingTags);
}

export async function parseText(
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
  return analyzeTextContent(
    ai,
    googleAIObj,
    fileBuffer.toString("utf-8"),
    existingTags,
  );
}

export async function parseData(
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
  return analyzeTextContent(
    ai,
    googleAIObj,
    fileBuffer.toString("utf-8"),
    existingTags,
  );
}

export async function parseCode(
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
  return analyzeTextContent(
    ai,
    googleAIObj,
    fileBuffer.toString("utf-8"),
    existingTags,
  );
}

export async function parseImage(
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
  const bucket = getStorageInstance().bucket();
  const file = bucket.file(filePath);
  const [url] = await file.getSignedUrl({
    action: "read",
    expires: Date.now() + 15 * 60 * 1000, // 15 minutes
  });

  const { prompt, model, temperature } = await getPrompt(
    "analyzing-image-for-summary",
    { existing_tags: existingTags },
  );

  const result = await ai.generate({
    prompt: [{ media: { url, contentType } }, { text: prompt }],
    model: googleAIObj.model(model.modelId),
    config: { temperature },
    output: { schema: SummaryResponseSchema },
  });

  const summary = result.output;

  if (!summary) {
    throw new Error("Failed to generate summary from AI for the image.");
  }

  return { ...summary, usage: result.usage };
}
