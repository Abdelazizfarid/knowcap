/**
 * Cloud function to resume a recording session
 * - Instructs recall.ai to resume recording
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
 * Resume a recall.ai bot recording
 * @param {string} botId - The recall.ai bot ID
 * @returns {Promise<void>}
 */
async function resumeRecallBot(botId: string): Promise<void> {
  try {
    // Use the base URL from secrets
    const apiBaseUrl = "https://us-west-2.recall.ai/api/v1";
    const botResumeEndpoint = `${apiBaseUrl}/bot/${botId}/resume_recording/`;

    // Make the API call to recall.ai to resume recording
    await axios.post(
      botResumeEndpoint,
      {},
      {
        headers: {
          Authorization: `Token ${recallApiKey.value().trim()}`,
          "Content-Type": "application/json",
        },
      },
    );

    logger.info("Resumed recall.ai bot recording", { botId });
  } catch (error) {
    logger.error("Error resuming recall.ai bot recording", {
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
 * Cloud function to resume a recording session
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

export const resumeSession = onCall(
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

      // Check if the session is completed
      if (sessionData.status === "completed") {
        throw new HttpsError(
          "failed-precondition",
          "Cannot resume a completed session",
        );
      }

      if (sessionData.isPaused !== true) {
        return {
          success: true,
          message: "Session is not paused",
        };
      }

      // If there's a recall bot ID, try to resume it
      if (sessionData.recallBotId) {
        try {
          await resumeRecallBot(sessionData.recallBotId);
        } catch (recallError) {
          logger.error("Failed to resume recall bot", {
            sessionId,
            botId: sessionData.recallBotId,
            error: recallError instanceof Error
              ? recallError.message
              : String(recallError),
          });
          throw new HttpsError(
            "internal",
            `Failed to resume bot: ${recallError instanceof Error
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

      // Update the session to mark it as resumed
      await db.collection("Sessions").doc(sessionId).update({
        isPaused: false,
        resumedAt: FieldValue.serverTimestamp(),
        "metadata.updatedAt": FieldValue.serverTimestamp(),
      });

      return {
        success: true,
        message: "Session resumed successfully",
      };
    } catch (error) {
      logger.error("Error in resumeSession", {
        error: error instanceof Error ? error.message : String(error),
        userId: request.auth?.uid,
      });

      if (error instanceof HttpsError) {
        throw error;
      }

      throw new HttpsError(
        "internal",
        `Failed to resume session: ${error instanceof Error ? error.message : "Unknown error"
        }`,
      );
    }
  },
);

