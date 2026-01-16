/**
 * Utility functions specific to the chat feature.
 */
import * as logger from "firebase-functions/logger";

import { v4 as uuidv4 } from "uuid";
import { GoogleAIFileManager } from "@google/generative-ai/server";

/**
 * Waits for a file uploaded to Google AI to become active.
 * @param fileManager The GoogleAIFileManager instance.
 * @param fileName The name of the file to check.
 * @returns A promise that resolves when the file is active.
 */
export async function waitForFileActive(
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

/**
 * Sends an error message to the chat.
 * @param db The Firestore instance.
 * @param projectId The ID of the project.
 * @param chatId The ID of the chat.
 * @param messageRef The reference to the original message document.
 * @param errorCode The error code.
 * @param errorMessage The error message.
 */
export async function sendErrorToChat(
  db: FirebaseFirestore.Firestore,
  projectId: string,
  chatId: string,
  messageRef: FirebaseFirestore.DocumentReference,
  errorCode: string,
  errorMessage: string,
) {
  await db
    .collection("Projects")
    .doc(projectId)
    .collection("Chats")
    .doc(chatId)
    .collection("Messages")
    .add({
      sender: "AI",
      senderId: null,
      parts: [
        {
          id: uuidv4(),
          type: "text",
          content: errorMessage,
          error: {
            code: errorCode,
            message: errorMessage,
          },
        },
      ],
      context: [],
      metadata: {
        createdAt: new Date(),
      },
    });
  await messageRef.update({ state: "failed", error: errorCode });
}
