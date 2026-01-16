/**
 * Cloud function to pause a recording session
 * - Instructs recall.ai to pause recording
 * - Updates the session status in Firestore
 */

import { HttpsError, onCall } from "firebase-functions/v2/https";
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
 * Pause a recall.ai bot recording
 * @param {string} botId - The recall.ai bot ID
 * @returns {Promise<void>}
 */
async function pauseRecallBot(botId: string): Promise<void> {
  try {
    // Use the base URL from secrets
    const apiBaseUrl = "https://us-west-2.recall.ai/api/v1";
    const botPauseEndpoint = `${apiBaseUrl}/bot/${botId}/pause_recording/`;

    // Make the API call to recall.ai to pause recording
    await axios.post(
      botPauseEndpoint,
      {},
      {
        headers: {
          Authorization: `Token ${recallApiKey.value().trim()}`,
          "Content-Type": "application/json",
        },
      },
    );

    logger.info("Paused recall.ai bot recording", { botId });
  } catch (error) {
    logger.error("Error pausing recall.ai bot recording", {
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
 * Cloud function to pause a recording session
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

export const pauseSession = onCall(
  {
    secrets: [recallApiKey],
    ...runtimeOpts,
    memory: "1GiB"
  },
  async (request: CallableRequest) => {
    try {
      // Validate authentication
      if (!request.auth) {
        throw new HttpsError("unauthenticated", "Authentication required");
      }

      const userId = request.auth.uid;
      const { sessionId } = request.data;

      // Validate input
      if (!sessionId) {
        throw new HttpsError("invalid-argument", "sessionId is required");
      }

      // Get the session from Firestore
      const db = getFirestoreInstance();
      const sessionDoc = await db.collection("Sessions").doc(sessionId).get();

      if (!sessionDoc.exists) {
        throw new HttpsError("not-found", `Session not found: ${sessionId}`);
      }

      const sessionData = sessionDoc.data();
      if (!sessionData) {
        throw new HttpsError("not-found", `Session data is empty: ${sessionId}`);
      }

      // Check if the session belongs to the user
      if (sessionData.userId !== userId) {
        throw new HttpsError(
          "permission-denied",
          "Session does not belong to this user",
        );
      }

      // Check if the session is already completed or paused
      if (sessionData.status === "completed") {
        throw new HttpsError(
          "failed-precondition",
          "Cannot pause a completed session",
        );
      }

      if (sessionData.isPaused === true) {
        return {
          success: true,
          message: "Session is already paused",
        };
      }

      // If there's a recall bot ID, try to pause it
      if (sessionData.recallBotId) {
        try {
          await pauseRecallBot(sessionData.recallBotId);
        } catch (recallError) {
          logger.error("Failed to pause recall bot", {
            sessionId,
            botId: sessionData.recallBotId,
            error: recallError instanceof Error
              ? recallError.message
              : String(recallError),
          });
          throw new HttpsError(
            "internal",
            `Failed to pause bot: ${recallError instanceof Error
              ? recallError.message
              : "Unknown error"
            }`,
          );
        }
      } else {
        throw new HttpsError(
          "failed-precondition",
          "No recall bot ID found for session",
        );
      }

      // Update the session to mark it as paused
      await db.collection("Sessions").doc(sessionId).update({
        isPaused: true,
        pausedAt: FieldValue.serverTimestamp(),
        "metadata.updatedAt": FieldValue.serverTimestamp(),
      });

      return {
        success: true,
        message: "Session paused successfully",
      };
    } catch (error) {
      logger.error("Error in pauseSession", {
        error: error instanceof Error ? error.message : String(error),
        userId: request.auth?.uid,
      });

      if (error instanceof HttpsError) {
        throw error;
      }

      throw new HttpsError(
        "internal",
        `Failed to pause session: ${error instanceof Error ? error.message : "Unknown error"
        }`,
      );
    }
  },
);

