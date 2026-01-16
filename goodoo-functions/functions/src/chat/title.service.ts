/**
 * Service for generating a title for a new chat.
 */
import { getFirestore } from "firebase-admin/firestore";
import * as logger from "firebase-functions/logger";
import { getPrompt } from "../prompts/promptManager";
import { genkit } from "genkit";
import { googleAI } from "@genkit-ai/googleai";
import { defineSecret } from "firebase-functions/params";
import { TitleResponseSchema } from "./chat.types";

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

/**
 * Generates and sets a title for a new chat.
 * @param projectId The ID of the project.
 * @param chatId The ID of the chat.
 * @param messageContent The content of the first message.
 */
export async function generateChatTitle(
  projectId: string,
  chatId: string,
  messageContent: string,
) {
  const trace = `[${chatId}]`;
  logger.info(`${trace} First message in chat, generating title.`);

  try {
    const {
      prompt: titlePrompt,
      model: titleModel,
      temperature: titleTemperature,
    } = await getPrompt("setting-title-for-new-chats", {
      message: messageContent,
    });

    const ai = getGenkitInstance();
    const titleResult = await ai.generate({
      prompt: titlePrompt,
      model: googleAI.model(titleModel.modelId),
      config: { temperature: titleTemperature },
      output: { schema: TitleResponseSchema },
    });
    const generatedTitle = titleResult.output?.title;

    if (generatedTitle) {
      const db = getFirestore();
      await db
        .collection("Projects")
        .doc(projectId)
        .collection("Chats")
        .doc(chatId)
        .update({ title: generatedTitle });
      logger.info(`${trace} Generated and set title: "${generatedTitle}"`);
    } else {
      logger.warn(`${trace} Title generation failed.`);
    }
  } catch (error) {
    logger.error(`${trace} Error generating chat title:`, error);
  }
}
