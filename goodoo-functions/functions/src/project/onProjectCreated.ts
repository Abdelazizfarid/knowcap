import { onDocumentCreated } from "firebase-functions/v2/firestore";
import * as logger from "firebase-functions/logger";
import { getStorageInstance } from "../utils/firebaseAdmin";
import { getPrompt } from "../prompts/promptManager";
import { genkit, z } from "genkit";
import { googleAI } from "@genkit-ai/googleai";
import { openAI } from "@genkit-ai/compat-oai/openai";
import { defineSecret } from "firebase-functions/params";
import { FieldValue } from "firebase-admin/firestore";

const genkitApiKey = defineSecret("GENKIT_API_KEY");
const openaiApiKey = defineSecret("OPENAI_API_KEY");

function getGoogleAIInstance() {
  return genkit({
    plugins: [
      googleAI({
        apiKey: genkitApiKey.value(),
      }),
    ],
    model: googleAI.model("gemini-2.5-pro"),
  });
}

function getOpenAIInstance() {
  return genkit({
    plugins: [
      openAI({
        apiKey: openaiApiKey.value(),
      }),
    ],
  });
}

const ColorResponseSchema = z.object({
  color: z.string().describe(
    'A single hexadecimal color code (e.g., "#RRGGBB") that represents the project.',
  ),
});

export const onProjectCreated = onDocumentCreated(
  {
    document: "Projects/{projectId}",
    secrets: [genkitApiKey, openaiApiKey],
    memory: "1GiB",
    timeoutSeconds: 300,
  },
  async (event) => {
    const snapshot = event.data;
    if (!snapshot) {
      logger.info("No data associated with the event. Exiting.");
      return;
    }

    const projectId = event.params.projectId;
    const projectData = snapshot.data();
    const { name, description } = projectData;

    // Check if color or image already exist
    if (projectData.color || projectData.coverImage) {
      logger.info(
        `Project ${projectId} already has a color or cover image. Skipping.`,
      );
      return;
    }

    try {
      // 1. Generate Color
      const {
        prompt: colorPrompt,
        model: colorModel,
        temperature: colorTemperature,
      } = await getPrompt("project-color-generation", {
        projectName: name,
        projectDescription: description,
      });

      const googleAi = getGoogleAIInstance();
      const colorResult = await googleAi.generate({
        prompt: colorPrompt,
        model: googleAI.model(colorModel.modelId),
        config: { temperature: colorTemperature },
        output: { schema: ColorResponseSchema },
      });

      const generatedColor = colorResult.output?.color;

      // 2. Generate Image
      const imagePromptResult = await getPrompt("project-image-generation", {
        projectName: name,
        projectDescription: description,
      }) as { [key: string]: any };

      const openAi = getOpenAIInstance();

      // Build config dynamically
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const imageGenConfig: any = {};
      if (imagePromptResult.size) imageGenConfig.size = imagePromptResult.size;
      if (imagePromptResult.background) {
        imageGenConfig.background = imagePromptResult.background;
      }
      if (imagePromptResult.moderation) {
        imageGenConfig.moderation = imagePromptResult.moderation;
      }
      if (imagePromptResult.output_compression) {
        imageGenConfig.output_compression =
          imagePromptResult.output_compression;
      }
      if (imagePromptResult.output_format) {
        imageGenConfig.output_format = imagePromptResult.output_format;
      }
      if (imagePromptResult.quality) {
        imageGenConfig.quality = imagePromptResult.quality;
      }

      console.log("config >> ", imageGenConfig);

      const imageResponse = await openAi.generate({
        model: openAI.model(imagePromptResult.model),
        prompt: imagePromptResult.prompt,
        config: imageGenConfig,
      });

      const imageMedia = imageResponse.media;
      if (!imageMedia || !imageMedia.url) {
        throw new Error("Image generation failed, no media url returned.");
      }

      const dataUrlParts = imageMedia.url.split(",");
      if (dataUrlParts.length !== 2 || !dataUrlParts[1]) {
        throw new Error(
          "Invalid data URL format received from image generation.",
        );
      }
      const imageBuffer = Buffer.from(dataUrlParts[1], "base64");

      // 3. Upload image to storage
      const bucket = getStorageInstance().bucket();
      const imagePath = `projects/${projectId}/cover-image.png`;
      const file = bucket.file(imagePath);

      await file.save(imageBuffer, {
        metadata: {
          contentType: imageMedia.contentType || "image/png",
        },
      });

      // 4. Update Firestore
      await snapshot.ref.update({
        color: generatedColor || "#FFFFFF", // fallback color
        coverImage: imagePath,
        "metadata.updatedAt": FieldValue.serverTimestamp(),
      });

      logger.info(
        `Successfully generated color and image for project ${projectId}.`,
      );
    } catch (error) {
      logger.error(`Error generating assets for project ${projectId}:`, error);
      // Optionally update the document with an error status
      await snapshot.ref.update({
        "metadata.assetGenerationError": error instanceof Error
          ? error.message
          : "Unknown error",
      });
    }
  },
);
