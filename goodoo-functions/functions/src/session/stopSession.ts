/**
 * Cloud function to stop a recording session
 * - Instructs recall.ai to leave the meeting
 * - Updates the session status in Firestore
 */

import { onCall } from "firebase-functions/v2/https";
import { FieldValue } from "firebase-admin/firestore";
import { logger } from "firebase-functions/v2";
import axios from "axios";
import { defineSecret } from "firebase-functions/params";
import { getFirestoreInstance } from "../utils/firebaseAdmin";

// Define the Recall API secrets
const recallApiKey = defineSecret("RECALL_API_KEY");

// Maximum runtime configuration
const runtimeOpts = {
  timeoutSeconds: 60,
  minInstances: 1,
};

/**
 * Stop a recall.ai bot
 * @param {string} botId - The recall.ai bot ID
 * @returns {Promise<void>}
 */
async function stopRecallBot(botId: string): Promise<void> {
  try {
    // Use the base URL from secrets
    const apiBaseUrl = "https://us-west-2.recall.ai/api/v1";
    const botLeaveCallEndpoint = `${apiBaseUrl}/bot/${botId}/leave_call/`;

    // Make the API call to recall.ai to remove the bot from the call
    await axios.post(
      botLeaveCallEndpoint,
      {},
      {
        headers: {
          Authorization: `Token ${recallApiKey.value()}`,
          "Content-Type": "application/json",
        },
      },
    );

    logger.info("Removed recall.ai bot from call", { botId });
  } catch (error) {
    logger.error("Error removing recall.ai bot from call", {
      botId,
      error: axios.isAxiosError(error) && error.response
        ? JSON.stringify(error.response.data)
        : error instanceof Error
        ? error.message
        : String(error),
    });
    // Re-throw the error to be handled by the caller
    throw error;
  }
}

/**
 * Cloud function to stop a recording session
 */
// Define interface for the callable request
interface CallableRequest {
  auth?: {
    uid: string;
  };
  data: {
    sessionId: string;
  };
}

export const stopSession = onCall(
  {
    secrets: [recallApiKey],
    ...runtimeOpts,
    memory: "1GiB" },
  async (request: CallableRequest) => {
    try {
      // Validate authentication
      if (!request.auth) {
        throw new Error("Unauthorized: User must be authenticated");
      }

      const userId = request.auth.uid;
      const { sessionId } = request.data;

      // Validate input
      if (!sessionId) {
        throw new Error("Missing required parameter: sessionId");
      }

      // Get the session from Firestore
      const db = getFirestoreInstance();
      const sessionDoc = await db.collection("Sessions").doc(sessionId).get();

      if (!sessionDoc.exists) {
        throw new Error(`Session not found: ${sessionId}`);
      }

      const sessionData = sessionDoc.data();
      if (!sessionData) {
        throw new Error(`Session data is empty: ${sessionId}`);
      }

      // Check if the session belongs to the user
      if (sessionData.userId !== userId) {
        throw new Error("Unauthorized: Session does not belong to this user");
      }

      // Check if the session is already completed
      if (sessionData.status === "completed") {
        return {
          success: true,
          message: "Session was already completed",
        };
      }

      // If there's a recall bot ID, try to stop it, but continue even if it fails
      if (sessionData.recallBotId) {
        try {
          await stopRecallBot(sessionData.recallBotId);
        } catch (recallError) {
          // Log the error but continue with completing the session
          logger.error(
            "Failed to stop recall bot, but will still mark session as completed",
            {
              sessionId,
              botId: sessionData.recallBotId,
              error: recallError instanceof Error
                ? recallError.message
                : String(recallError),
            },
          );
        }
      } else {
        logger.warn("No recall bot ID found for session", { sessionId });
      }

      // Mark the session as uploading
      await db.collection("Sessions").doc(sessionId).update({
        status: "uploading",
        endedAt: FieldValue.serverTimestamp(),
      });

      return {
        success: true,
        message: "Session stopped successfully",
      };
    } catch (error) {
      logger.error("Error in stopSession", {
        error: error instanceof Error ? error.message : String(error),
        userId: request.auth?.uid,
      });

      throw new Error(
        `Failed to stop session: ${
          error instanceof Error ? error.message : "Unknown error"
        }`,
      );
    }
  },
);
