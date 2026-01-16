/**
 * Cloud function to start a recording session
 * - Accepts meet URL
 * - Detects if user is already in a session
 * - Creates a session
 * - Sets a unique stream key
 * - Sends request to recall.ai
 */

import { HttpsError, onCall } from "firebase-functions/v2/https";
import { FieldValue } from "firebase-admin/firestore";
import { logger } from "firebase-functions/v2";
import axios from "axios";
import { v4 as uuidv4 } from "uuid";
import { defineSecret, defineString } from "firebase-functions/params";
import { getFirestoreInstance } from "../utils/firebaseAdmin";
import { getLogoBase64 } from "../utils/getLogo";
import { hasSufficientCredits } from "../utils/limitation";
import * as semver from "semver";

// Define interface for the callable request
interface CallableRequest {
  auth?: {
    uid: string;
  };
  data: {
    meetUrl: string;
    projectId: string; // Project ID for associating the session with a project
    version: string;
    meetingTitle?: string; // Optional: title from calendar integration for Source naming
  };
}

// Import shared utilities if needed
// const { getFileDownloadUrl } = require("./utils/storageUtils");

// Define the Recall API secrets and environment configuration
const recallApiKey = defineSecret("RECALL_API_KEY");
const recallWebhookUrl = defineString("RECALL_WEBHOOK_URL", {
  default: "https://recallwebhook-fc46wirs3a-uc.a.run.app",
});
const aiModel = defineString("AI_MODEL", { default: "gemini-2.5-pro" });
const rtmpServerUrl = defineString("RTMP_SERVER_URL", {
  default: "rtmp://localhost:1935",
});

// Maximum runtime configuration
const runtimeOpts = {
  timeoutSeconds: 60,
  minInstances: 1,
};

/**
 * Generate a unique stream key
 * @returns A unique stream key
 */
function generateStreamKey(): string {
  return `sk_${uuidv4().replace(/-/g, "").substring(0, 16)}`;
}

/**
 * Check if a user is already in an active session for a specific project and meeting
 * @param userId - The user ID
 * @param projectId - The project ID
 * @param meetUrl - The meeting URL
 * @returns Session status
 */
async function startRecallBot(
  meetUrl: string,
  streamKey: string,
  botName?: string,
): Promise<{ botId: string }> {
  // Use the environment configuration for RTMP URL
  // const rtmpUrl = rtmpServerUrl.value();
  try {
    // Construct the full RTMP URL with the stream key
    const fullRtmpUrl = `${rtmpServerUrl.value()}/live/${streamKey}`;

    // Use the base URL from secrets
    const apiBaseUrl = "https://us-west-2.recall.ai/api/v1";
    const botEndpoint = `${apiBaseUrl}/bot`;

    // Make the API call to recall.ai
    const response = await axios.post(
      botEndpoint,
      {
        meeting_url: meetUrl,
        bot_name: botName || "Knowcap Recording Bot",
        automatic_video_output: {
          in_call_recording: {
            kind: "jpeg",
            b64_data: getLogoBase64(),
          },
        },
        automatic_leave: {
          everyone_left_timeout: {
            timeout: 30, // in seconds
          },
          noone_joined_timeout: 300, // 5 minutes
          waiting_room_timeout: 300, // 5 minutes
        },
        recording_config: {
          video_mixed_flv: {},
          retention: null,
          realtime_endpoints: [
            {
              type: "rtmp",
              url: fullRtmpUrl,
              events: ["video_mixed_flv.data"],
            },
            {
              type: "webhook",
              url: recallWebhookUrl.value(),
              events: [
                "participant_events.join",
                "participant_events.leave",
              ],
            },
          ],
        },
      },
      {
        headers: {
          Authorization: `Token ${recallApiKey.value().trim()}`,
          "Content-Type": "application/json",
        },
      },
    );

    logger.info("Started recall.ai bot", {
      botId: response.data.id,
      meetUrl,
    });

    return { botId: response.data.id };
  } catch (error) {
    logger.error("Error starting recall.ai bot", {
      meetUrl,
      error: axios.isAxiosError(error) && error.response
        ? JSON.stringify(error.response.data)
        : error instanceof Error
        ? error.message
        : String(error),
    });
    throw error;
  }
}

/**
 * Cloud function to start a recording session
 */
export const startSession = onCall(
  {
    secrets: [recallApiKey],
    memory: "1GiB",
    ...runtimeOpts,
  },
  async (request: CallableRequest) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Authentication required");
    }

    const userId = request.auth.uid;
    const { meetUrl: originalMeetUrl, projectId, version, meetingTitle } = request.data;

    if (!originalMeetUrl) {
      throw new HttpsError("invalid-argument", "Meeting URL is required");
    }
    if (!projectId) {
      throw new HttpsError("invalid-argument", "Project ID is required");
    }

    const meetUrl = originalMeetUrl.split("?")[0];
    const db = getFirestoreInstance();
    const userRef = db.collection("Users").doc(userId);
    const sessionsRef = db.collection("Sessions");

    try {
      // Version check
      if (!version) {
        throw new HttpsError("invalid-argument", "BEX version is required.");
      }
      const versionDoc = await db.collection("Global").doc("version").get();
      if (!versionDoc.exists) {
        throw new HttpsError("not-found", "Version document not found.");
      }
      const versions = versionDoc.data();
      if (
        versions?.bex &&
        (!semver.valid(version) || !semver.gte(version, versions.bex))
      ) {
        throw new HttpsError(
          "failed-precondition",
          `BEX version mismatch. Required: ${versions.bex} or newer, but got: ${version}. Please update your extension.`,
        );
      }
      // Check credits before proceeding
      const projectDoc = await db.collection("Projects").doc(projectId).get();
      const organizationId = projectDoc.data()?.organizationId;
      if (!organizationId) {
        throw new HttpsError(
          "not-found",
          `Project ${projectId} has no organization.`,
        );
      }
      if (!(await hasSufficientCredits(organizationId))) {
        throw new HttpsError(
          "failed-precondition",
          "Insufficient credits. Please upgrade your plan or buy more credits.",
        );
      }

      // Use a transaction to atomically check for an active session and create a new one.
      const { sessionId, streamKey } = await db.runTransaction(
        async (transaction) => {
          const userDoc = await transaction.get(userRef);
          if (!userDoc.exists) {
            throw new Error("User document not found.");
          }
          const userData = userDoc.data();

          // Check if there's a reference to an active or pending session on the user document
          if (userData?.activeSessionId) {
            const existingSessionRef = sessionsRef.doc(
              userData.activeSessionId,
            );
            const existingSessionDoc = await transaction.get(
              existingSessionRef,
            );

            // If the session exists and is still marked as active or pending, prevent a new one
            if (
              existingSessionDoc.exists &&
              (existingSessionDoc.data()?.status === "active" ||
                existingSessionDoc.data()?.status === "pending")
            ) {
              logger.warn(
                `User ${userId} already has a session: ${userData.activeSessionId} with status: ${existingSessionDoc.data()?.status}`,
              );
              throw new Error(
                `User already has a ${existingSessionDoc.data()?.status} session. Please stop it first.`,
              );
            }
          }

          // Check if an active or pending session already exists for this meeting and project
          const activeSessionQuery = sessionsRef
            .where("meetUrl", "==", meetUrl)
            .where("projectId", "==", projectId)
            .where("status", "in", ["active", "pending"]);
          const activeSessionSnapshot = await transaction.get(
            activeSessionQuery,
          );

          if (!activeSessionSnapshot.empty) {
            const existingSession = activeSessionSnapshot.docs[0];
            const existingStatus = existingSession.data()?.status;
            logger.warn(
              `A ${existingStatus} session already exists for this meeting and project.`,
              { projectId, meetUrl, sessionId: existingSession.id },
            );
            throw new Error(
              `A bot is already ${existingStatus === "pending" ? "waiting to join" : "recording"} for this project in this meeting. Please stop it first.`,
            );
          }

          // If no active session, proceed to create a new one
          const newStreamKey = generateStreamKey();
          const newSessionId = uuidv4();
          const newSessionRef = sessionsRef.doc(newSessionId);

          const sessionData: Record<string, unknown> = {
            id: newSessionId,
            userId,
            meetUrl,
            streamKey: newStreamKey,
            projectId,
            name: meetUrl.split("/").pop() || "Unnamed Session",
            createdAt: FieldValue.serverTimestamp(),
            status: "pending",
            aiModel: aiModel.value(),
            version: "v1",
          };

          // Add meeting title if provided (for Source naming)
          if (meetingTitle) {
            sessionData.scheduledMeetingTitle = meetingTitle;
          }

          transaction.set(newSessionRef, sessionData);
          transaction.update(userRef, { activeSessionId: newSessionId });

          return { sessionId: newSessionId, streamKey: newStreamKey };
        },
      );

      // The transaction was successful, now call the external Recall.ai service
      const userDoc = await userRef.get();
      const botName = userDoc.data()?.settings?.botName;

      const { botId } = await startRecallBot(meetUrl, streamKey, botName);

      // Update the session with the bot ID (outside the transaction)
      await sessionsRef.doc(sessionId).update({ recallBotId: botId });

      return {
        success: true,
        sessionId,
        streamKey,
        botId,
      };
    } catch (error) {
      logger.error("Error in startSession", {
        error: error instanceof Error ? error.message : String(error),
        userId: request.auth?.uid,
      });

      if (error instanceof HttpsError) {
        throw error;
      }
      // Ensure a user-friendly error is thrown back to the client
      const errorMessage = error instanceof Error
        ? error.message
        : "Unknown error";
      throw new HttpsError(
        "internal",
        `Failed to start session: ${errorMessage}`,
      );
    }
  },
);
