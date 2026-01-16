import { getPrompt } from "../../prompts/promptManager";
import { getStorageInstance } from "../../utils/firebaseAdmin";
import { z } from "genkit";
import { googleAI } from "@genkit-ai/googleai";
import { logger } from "firebase-functions/v2";

// Schema for AI response, including transcription and summary
const MediaAnalysisSchema = z.object({
  title: z.string().describe(
    "A short, concise title for the content based on its transcription.",
  ),
  description: z.string().describe(
    "A brief summary of the content based on its transcription.",
  ),
  tags: z
    .array(z.string())
    .optional()
    .describe(
      "A list of relevant tags for this content. Use existing tags if possible.",
    ),
  transcript: z.array(
    z.object({
      content: z.string().describe("The transcribed text."),
      timestamp: z.string().describe(
        "Timestamp in MM:SS format from the start of the media.",
      ),
      type: z.enum(["audio", "mixed"]).describe(
        "Type of event. 'audio' for speech, 'mixed' for speech with other sounds.",
      ),
      speaker: z.string().optional().describe("The speaker, if identifiable."),
    }),
  ).describe("Array of transcript entries in chronological order."),
});

// Generate a signed URL for a file in Firebase Storage
async function getSignedUrl(filePath: string): Promise<string> {
  const bucket = getStorageInstance().bucket();
  const file = bucket.file(filePath);
  const [url] = await file.getSignedUrl({
    action: "read",
    expires: Date.now() + 15 * 60 * 1000, // 15 minutes
  });
  return url;
}

export async function parseMedia(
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
  transcription: any[];
  usage: { inputTokens: number; outputTokens: number };
}> {
  const signedUrl = await getSignedUrl(filePath);

  logger.info(
    `Processing ${fileType} with content type ${contentType} from signed URL.`,
  );

  const { prompt, model, temperature } = await getPrompt(
    "analyzing-media-for-transcription",
    {
      // For a single file upload, there's no previous transcription context.
      previous_transcription: "",
      existing_tags: existingTags,
    },
  );

  const promptParts = [
    { media: { url: signedUrl, contentType } },
    { text: prompt },
  ];

  const result = await ai.generate({
    prompt: promptParts,
    model: googleAIObj.model(model.modelId),
    config: { temperature },
    output: { schema: MediaAnalysisSchema },
  });

  const analysis = result.output;

  if (!analysis) {
    throw new Error(
      "Failed to generate analysis from AI. The response was empty.",
    );
  }

  return {
    title: analysis.title,
    description: analysis.description,
    tags: analysis.tags,
    transcription: analysis.transcript,
    usage: result.usage,
  };
}
