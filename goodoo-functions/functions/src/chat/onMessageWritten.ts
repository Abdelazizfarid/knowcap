/**
 * Cloud function that triggers on the creation of a new message.
 * It uses an AI to generate a response based on the chat history and context.
 */
import { onDocumentWritten } from "firebase-functions/v2/firestore";
import * as logger from "firebase-functions/logger";
import { defineSecret } from "firebase-functions/params";
import { handleNewMessage } from "./chat.service";

// Define API key as a secret parameter
const apiKey = defineSecret("GENKIT_API_KEY");

export const onMessageWritten = onDocumentWritten(
  {
    document: "Projects/{projectId}/Chats/{chatId}/Messages/{messageId}",
    secrets: [apiKey],
    memory: "1GiB",
    timeoutSeconds: 300, // 5 minutes
    minInstances: 1,
  },
  async (event) => {
    const { projectId, chatId, messageId } = event.params;
    const trace = `[${chatId}/${messageId}]`;
    const message = event.data?.after;

    if (!message) {
      logger.info(`${trace} No message data found, exiting function.`);
      return;
    }

    const messageData = message.data();

    if (!messageData) {
      logger.info(`${trace} Message has no data, skipping.`);
      return;
    }

    if (messageData.state !== "processing") {
      logger.info(`${trace} Message is not in 'processing' state, skipping.`);
      return;
    }

    if (messageData.senderId === null || messageData.sender === "AI") {
      logger.info(`${trace} Message was sent by AI, skipping.`);
      return;
    }

    logger.info(`${trace} Processing message.`, {
      projectId,
      chatId,
      messageId,
    });

    await handleNewMessage(projectId, chatId, message);
  },
);