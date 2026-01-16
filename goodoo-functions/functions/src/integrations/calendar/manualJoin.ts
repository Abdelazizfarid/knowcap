/**
 * Manual Join Scheduled Meeting
 * Allows user to manually trigger bot to join a scheduled meeting
 */

import { onCall, CallableRequest, HttpsError } from "firebase-functions/v2/https";
import { defineSecret, defineString } from "firebase-functions/params";
import { logger } from "firebase-functions/v2";
import { FieldValue } from "firebase-admin/firestore";
import axios from "axios";
import { v4 as uuidv4 } from "uuid";
import { getFirestoreInstance } from "../../utils/firebaseAdmin";
import { hasSufficientCredits } from "../../utils/limitation";
import { getLogoBase64 } from "../../utils/getLogo";
import { ScheduledMeetingData, getMeetingPlatform } from "./types";

const recallApiKey = defineSecret("RECALL_API_KEY");
const recallWebhookUrl = defineString("RECALL_WEBHOOK_URL", {
  default: "https://recallwebhook-fc46wirs3a-uc.a.run.app",
});
const rtmpServerUrl = defineString("RTMP_SERVER_URL", {
  default: "rtmp://localhost:1935",
});
const aiModel = defineString("AI_MODEL", { default: "gemini-3.0-flash" });

/**
 * Generate a unique stream key
 */
function generateStreamKey(): string {
  return uuidv4();
}

/**
 * Start Recall.ai bot for a meeting
 */
async function startRecallBot(
  meetUrl: string,
  streamKey: string,
  botName?: string
): Promise<{ botId: string }> {
  const fullRtmpUrl = `${rtmpServerUrl.value()}/live/${streamKey}`;
  const apiBaseUrl = "https://us-west-2.recall.ai/api/v1";
  const botEndpoint = `${apiBaseUrl}/bot`;

  // Increase waiting room timeout for Microsoft Teams meetings (10 minutes)
  // Teams meetings often require manual admission by the organizer
  const meetingPlatform = getMeetingPlatform(meetUrl);
  const waitingRoomTimeout = meetingPlatform === "microsoft-teams" ? 600 : 300;

  const requestBody = {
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
        timeout: 30,
      },
      noone_joined_timeout: 300,
      waiting_room_timeout: waitingRoomTimeout,
    },
    recording_config: {
      video_mixed_flv: {},
      retention: null,
      transcript: {
        provider: {
          recallai_streaming: {
            mode: "prioritize_low_latency",
            language_code: "en",
          },
        },
      },
      realtime_endpoints: [
        {
          type: "rtmp",
          url: fullRtmpUrl,
          events: ["video_mixed_flv.data"],
        },
        {
          type: "webhook",
          url: recallWebhookUrl.value(),
          events: ["participant_events.join", "participant_events.leave"],
        },
      ],
    },
  };

  // Log the request being sent to Recall.ai
  logger.info("Sending request to Recall.ai to start bot", {
    meeting_url: meetUrl,
    meetingPlatform,
    requestBody: JSON.stringify(requestBody, null, 2),
  });

  const response = await axios.post(
    botEndpoint,
    requestBody,
    {
      headers: {
        Authorization: `Token ${recallApiKey.value()}`,
        "Content-Type": "application/json",
      },
    }
  );

  return { botId: response.data.id };
}

/**
 * Cloud Function to manually join a scheduled meeting
 */
export const joinScheduledMeeting = onCall(
  {
    secrets: [recallApiKey],
    timeoutSeconds: 120,
    memory: "1GiB",
  },
  async (request: CallableRequest<{ meetingId: string }>) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Authentication required");
    }

    const userId = request.auth.uid;
    const { meetingId } = request.data;

    if (!meetingId) {
      throw new HttpsError("invalid-argument", "meetingId is required");
    }

    const db = getFirestoreInstance();

    try {
      // Get the scheduled meeting
      const meetingDoc = await db
        .collection("ScheduledMeetings")
        .doc(meetingId)
        .get();

      if (!meetingDoc.exists) {
        throw new HttpsError("not-found", "Meeting not found");
      }

      const meetingData = meetingDoc.data() as ScheduledMeetingData;

      // Verify the meeting belongs to the user
      if (meetingData.userId !== userId) {
        throw new HttpsError("permission-denied", "You don't have permission to join this meeting");
      }

      // Check if meeting has a URL
      if (!meetingData.meetingUrl) {
        throw new HttpsError("failed-precondition", "Meeting does not have a meeting URL");
      }

      // Check if meeting is in a valid state to join
      if (meetingData.status === "joined" || meetingData.status === "joining" || meetingData.status === "waiting") {
        // Check if there's an active session
        if (meetingData.sessionId) {
          const sessionDoc = await db.collection("Sessions").doc(meetingData.sessionId).get();
          if (sessionDoc.exists && sessionDoc.data()?.status === "active") {
            throw new HttpsError("already-exists", "Bot is already in this meeting");
          }
        }
      }

      // Check if bot has already joined this meeting before (by checking botJoinedAt)
      // If botJoinedAt exists, we should still allow manual join but log it
      const botJoinedAt = meetingData.botJoinedAt;
      if (botJoinedAt) {
        logger.info(`Bot has joined this meeting before at ${botJoinedAt}, allowing manual rejoin`);
      }

      // Check credits
      const projectDoc = await db.collection("Projects").doc(meetingData.projectId).get();
      const projectData = projectDoc.data();
      
      if (!projectDoc.exists || projectData?.status === "archived" || projectData?.status === "deleted") {
        throw new HttpsError("failed-precondition", "Project is not active");
      }

      const organizationId = projectData?.organizationId;

      if (!organizationId || !(await hasSufficientCredits(organizationId))) {
        throw new HttpsError("resource-exhausted", "Insufficient credits");
      }

      // Use full URL for bot join (query parameters are needed for Teams authentication)
      const fullMeetUrl = meetingData.meetingUrl;
      // Clean URL (without query params) for database queries and session deduplication
      const cleanMeetUrl = fullMeetUrl.split("?")[0];
      
      // Check if there's already an active session for this meeting
      const activeSessionQuery = await db
        .collection("Sessions")
        .where("meetUrl", "==", cleanMeetUrl)
        .where("projectId", "==", meetingData.projectId)
        .where("status", "==", "active")
        .limit(1)
        .get();

      if (!activeSessionQuery.empty) {
        const existingSession = activeSessionQuery.docs[0];
        const existingSessionId = existingSession.id;
        const existingSessionStatus = existingSession.data().status;
        // If session is active, bot has already joined; if pending, bot is still waiting
        const meetingStatus = existingSessionStatus === "active" ? "joined" : "waiting";
        // Update meeting status and session ID
        await meetingDoc.ref.update({
          status: meetingStatus,
          sessionId: existingSessionId,
          botJoinedAt: botJoinedAt || FieldValue.serverTimestamp(),
          "metadata.updatedAt": FieldValue.serverTimestamp(),
        });
        return { success: true, sessionId: existingSessionId, message: "Bot is already in this meeting" };
      }

      // Mark as joining
      await meetingDoc.ref.update({
        status: "joining",
        "metadata.updatedAt": FieldValue.serverTimestamp(),
      });

      // Get user settings for bot name
      const userDoc = await db.collection("Users").doc(userId).get();
      const botName = userDoc.data()?.settings?.botName;

      // Generate session ID and stream key
      const sessionId = uuidv4();
      const streamKey = generateStreamKey();

      // Create session document (store clean URL for deduplication)
      await db.collection("Sessions").doc(sessionId).set({
        id: sessionId,
        userId,
        meetUrl: cleanMeetUrl,
        streamKey,
        projectId: meetingData.projectId,
        name: meetingData.title || cleanMeetUrl.split("/").pop() || "Unnamed Session",
        createdAt: FieldValue.serverTimestamp(),
        status: "pending",
        aiModel: aiModel.value(),
        version: "v1",
        scheduledMeetingTitle: meetingData.title,
        scheduledMeetingId: meetingId,
      });

      // Update user's active session
      await db.collection("Users").doc(userId).update({
        activeSessionId: sessionId,
      });

      // Start the Recall.ai bot with FULL URL (including query parameters for Teams auth)
      const { botId } = await startRecallBot(fullMeetUrl, streamKey, botName);

      // Update session with bot ID
      await db.collection("Sessions").doc(sessionId).update({
        recallBotId: botId,
      });

      // Update scheduled meeting to "waiting" - bot has started joining but may be in waiting room
      // Status will be updated to "joined" when bot.in_call_recording event fires (bot actually joined)
      // Or "denied" if bot is kicked/denied
      await meetingDoc.ref.update({
        status: "waiting",
        sessionId,
        botJoinedAt: FieldValue.serverTimestamp(),
        "metadata.updatedAt": FieldValue.serverTimestamp(),
      });

      logger.info(`Successfully started bot for manual join of meeting ${meetingId}`, {
        sessionId,
        botId,
        meetingTitle: meetingData.title,
      });

      return { success: true, sessionId, message: "Meeting join initiated" };
    } catch (error) {
      logger.error("Error manually joining scheduled meeting", {
        error: error instanceof Error ? error.message : String(error),
        meetingId,
        userId,
      });

      if (error instanceof HttpsError) {
        throw error;
      }

      throw new HttpsError("internal", "Failed to join meeting");
    }
  }
);

