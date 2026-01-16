/**
 * Microsoft Calendar Webhook Handler
 * Receives change notifications from Microsoft Graph API
 */

import { onRequest } from "firebase-functions/v2/https";
import { defineSecret } from "firebase-functions/params";
import { logger } from "firebase-functions/v2";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { getFirestoreInstance } from "../../../utils/firebaseAdmin";
import { getAuthenticatedGraphClient } from "../../../oauth/microsoft/client";
import {
  extractMeetingUrl,
  isSupportedMeetingUrl,
  generateOdtId,
  getMeetingPlatform,
  EventUpdateOp,
} from "../types";
import { scheduleJoinMeetingTask, cancelScheduledTask } from "../cloudTasks";

const microsoftClientId = defineSecret("MICROSOFT_CLIENT_ID");
const microsoftClientSecret = defineSecret("MICROSOFT_CLIENT_SECRET");

interface MicrosoftNotification {
  changeType: "created" | "updated" | "deleted";
  clientState: string;
  resource: string;
  resourceData?: {
    id?: string;
    "@odata.type"?: string;
  };
}

interface MicrosoftWebhookPayload {
  value: MicrosoftNotification[];
  validationToken?: string;
}

interface MicrosoftCalendarEvent {
  id: string;
  subject?: string;
  start?: {
    dateTime: string;
    timeZone: string;
  };
  end?: {
    dateTime: string;
    timeZone: string;
  };
  onlineMeeting?: {
    joinUrl?: string;
  };
  isOnlineMeeting?: boolean;
  isCancelled?: boolean;
}

/**
 * Fetch calendar events from Microsoft Graph API
 */
export async function fetchMicrosoftCalendarEvents(
  userId: string,
  clientId: string,
  clientSecret: string
): Promise<MicrosoftCalendarEvent[]> {
  const graphClient = await getAuthenticatedGraphClient(userId, clientId, clientSecret);
  if (!graphClient) {
    logger.warn(`No valid Graph client for user ${userId}`);
    return [];
  }

  // Get upcoming events (next 24 hours)
  const now = new Date();
  const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);

  try {
    const response = await graphClient
      .api("/me/calendarView")
      .query({
        startDateTime: now.toISOString(),
        endDateTime: tomorrow.toISOString(),
        $top: 100,
        $orderby: "start/dateTime",
        $select: "id,subject,start,end,onlineMeeting,isOnlineMeeting,isCancelled",
      })
      .get();

    return response.value || [];
  } catch (error) {
    logger.error(`Error fetching Microsoft calendar events for user ${userId}`, {
      error: error instanceof Error ? error.message : String(error),
    });
    throw error;
  }
}

/**
 * Get the necessary Firestore updates for Microsoft events
 * Performs ALL reads in the transaction
 */
export async function getMicrosoftEventUpdates(
  events: MicrosoftCalendarEvent[],
  userId: string,
  projectId: string,
  t?: FirebaseFirestore.Transaction,
  autoJoinBot?: boolean
): Promise<EventUpdateOp[]> {
  const db = getFirestoreInstance();
  const validEvents = events.filter(e => e.id);
  if (validEvents.length === 0) return [];

  const meetingRefs = validEvents.map(event => {
    const odtId = generateOdtId(event.id, userId);
    return db.collection("ScheduledMeetings").doc(odtId);
  });

  let snapshots: FirebaseFirestore.DocumentSnapshot[];
  if (t) {
    snapshots = await t.getAll(...meetingRefs);
  } else {
    snapshots = await db.getAll(...meetingRefs);
  }

  const ops: EventUpdateOp[] = [];

  for (let i = 0; i < validEvents.length; i++) {
    const event = validEvents[i];
    const meetingRef = meetingRefs[i];
    const existingDoc = snapshots[i];
    const existingData = existingDoc.exists ? existingDoc.data() : undefined;
    const odtId = meetingRef.id;

    // Check cancellation
    if (event.isCancelled) {
      if (existingData) {
        ops.push({
          type: "update",
          ref: meetingRef,
          data: {
            status: "cancelled",
            "metadata.updatedAt": FieldValue.serverTimestamp(),
          },
          cloudTaskName: existingData.cloudTaskName,
          logInfo: { eventId: event.id, userId, title: "Cancelled" }
        });
      }
      continue;
    }

    const meetingUrl = extractMeetingUrl(event);
    if (!meetingUrl || !isSupportedMeetingUrl(meetingUrl)) continue;

    if (!event.start?.dateTime || !event.end?.dateTime) {
      logger.warn(`Microsoft event ${event.id} missing start/end time`);
      continue;
    }

    const startTime = new Date(event.start.dateTime + "Z");
    const endTime = new Date(event.end.dateTime + "Z");

    if (startTime <= new Date()) continue;

    const title = event.subject || "Untitled Meeting";

    if (existingData) {
      // Update
      const existingStart = existingData.startTime?.toDate?.();
      const startTimeChanged = existingStart?.getTime() !== startTime.getTime();
      const titleChanged = existingData.title !== title;
      const urlChanged = existingData.meetingUrl !== meetingUrl;

      if (startTimeChanged || titleChanged || urlChanged) {
        let cloudTaskName = existingData.cloudTaskName;
        let taskToCancel: string | undefined;

        // Check if bot has already joined this meeting before
        const botHasJoinedBefore = !!existingData.botJoinedAt;
        
        // Only schedule cloud task if:
        // 1. User has autoJoinBot enabled (default to true if not provided for backward compatibility)
        // 2. Bot hasn't joined this meeting before
        const shouldScheduleTask = (autoJoinBot !== false) && !botHasJoinedBefore;

        if (startTimeChanged && cloudTaskName && shouldScheduleTask) {
           taskToCancel = cloudTaskName;
           // Side effect (async op), see Google implementation notes
           cloudTaskName = await scheduleJoinMeetingTask(odtId, startTime);
        } else if (!shouldScheduleTask && cloudTaskName) {
          // AutoJoin disabled or bot joined before, cancel existing task
          taskToCancel = cloudTaskName;
          cloudTaskName = undefined;
        }

        const updateData: any = {
           title,
           meetingUrl,
           startTime: Timestamp.fromDate(startTime),
           endTime: Timestamp.fromDate(endTime),
           autoJoin: shouldScheduleTask,
           "metadata.updatedAt": FieldValue.serverTimestamp(),
        };

        if (cloudTaskName) {
          updateData.cloudTaskName = cloudTaskName;
        } else if (taskToCancel) {
          // Remove cloudTaskName if we cancelled it
          updateData.cloudTaskName = FieldValue.delete();
        }

        if (urlChanged) {
          updateData.meetingPlatform = getMeetingPlatform(meetingUrl);
        }

        ops.push({
          type: "update",
          ref: meetingRef,
          data: updateData,
          cloudTaskName: taskToCancel,
          logInfo: { eventId: event.id, userId, title }
        });
      }
    } else {
       // Create
       // Only schedule cloud task if user has autoJoinBot enabled (default to true if not provided)
       // Note: For new meetings, botJoinedAt won't exist yet, so we don't check it
       const shouldScheduleTask = (autoJoinBot !== false);
       let cloudTaskName: string | undefined;
       let meetingPlatform: string | undefined;

       if (shouldScheduleTask) {
         cloudTaskName = await scheduleJoinMeetingTask(odtId, startTime);
         meetingPlatform = getMeetingPlatform(meetingUrl);
       }

        const newData: any = {
          id: odtId,
          odtId,
          userId,
          projectId,
          calendarEventId: event.id,
          provider: "microsoft",
          title,
          meetingUrl,
          startTime: Timestamp.fromDate(startTime),
          endTime: Timestamp.fromDate(endTime),
          status: "scheduled",
          autoJoin: shouldScheduleTask,
          metadata: {
            createdAt: FieldValue.serverTimestamp(),
            updatedAt: FieldValue.serverTimestamp(),
          },
        };

        // Only include meetingPlatform if it has a value (not undefined)
        if (meetingPlatform !== undefined && meetingPlatform !== null) {
          newData.meetingPlatform = meetingPlatform;
        }
        if (cloudTaskName) {
          newData.cloudTaskName = cloudTaskName;
        }

        ops.push({
          type: "set",
          ref: meetingRef,
          data: newData,
          logInfo: { eventId: event.id, userId, title }
        });
    }
  }

  return ops;
}

/**
 * Apply event updates to Firestore
 * Performs ALL writes
 */
export async function applyEventUpdates(
  ops: EventUpdateOp[],
  t?: FirebaseFirestore.Transaction
): Promise<void> {
  for (const op of ops) {
    if (op.cloudTaskName) {
      await cancelScheduledTask(op.cloudTaskName);
    }

    if (op.type === "set") {
      if (t) t.set(op.ref, op.data);
      else await op.ref.set(op.data);
    } else {
      if (t) t.update(op.ref, op.data);
      else await op.ref.update(op.data);
    }

    if (op.logInfo) {
      if (op.logInfo.title === "Cancelled") {
         logger.info(`Cancelled scheduled meeting for Microsoft event ${op.logInfo.eventId}`);
      } else if (op.type === "set") {
         logger.info(`Created scheduled meeting for Microsoft event ${op.logInfo.eventId}`, { userId: op.logInfo.userId, title: op.logInfo.title });
      } else {
         logger.info(`Updated scheduled meeting for Microsoft event ${op.logInfo.eventId}`, { userId: op.logInfo.userId, title: op.logInfo.title });
      }
    }
  }
}

/**
 * Sync Microsoft calendar events to Firestore
 * Performs all reads first, then all writes
 */
export async function syncMicrosoftEventsToDb(
  events: MicrosoftCalendarEvent[],
  userId: string,
  projectId: string,
  t?: FirebaseFirestore.Transaction,
  autoJoinBot?: boolean
): Promise<void> {
   const ops = await getMicrosoftEventUpdates(events, userId, projectId, t, autoJoinBot);
   await applyEventUpdates(ops, t);
}

/**
 * Process Microsoft calendar events and schedule/update meeting joins
 * Legacy wrapper for backward compatibility
 */
export async function processMicrosoftCalendarEvents(
  userId: string,
  projectId: string,
  clientId: string,
  clientSecret: string
): Promise<void> {
   // Get user's autoJoinBot setting
   const db = getFirestoreInstance();
   const userDoc = await db.collection("Users").doc(userId).get();
   const userData = userDoc.data();
   const autoJoinBot = userData?.settings?.autoJoinBot !== false; // Default to true for backward compatibility

   logger.info(`[Calendar Sync] User autoJoinBot setting: ${autoJoinBot}`, { userId });

   const events = await fetchMicrosoftCalendarEvents(userId, clientId, clientSecret);
   await syncMicrosoftEventsToDb(events, userId, projectId, undefined, autoJoinBot);
}

/**
 * Microsoft Calendar webhook endpoint
 * Receives change notifications from Microsoft Graph
 */
export const microsoftCalendarWebhook = onRequest(
  {
    secrets: [microsoftClientId, microsoftClientSecret],
    timeoutSeconds: 60,
    memory: "1GiB",
  },
  async (req, res) => {
    // Handle validation request from Microsoft
    const validationToken = req.query.validationToken;
    if (validationToken) {
      logger.info("Responding to Microsoft webhook validation");
      res.status(200).contentType("text/plain").send(validationToken);
      return;
    }

    // Process the notification
    try {
      const payload = req.body as MicrosoftWebhookPayload;
      const notifications = payload.value || [];

      logger.info("Received Microsoft Calendar webhook", {
        notificationCount: notifications.length,
      });

      // Respond immediately to acknowledge receipt (Microsoft requires < 3 seconds)
      res.status(202).send("Accepted");

      const db = getFirestoreInstance();

      for (const notification of notifications) {
        try {
          // Extract userId from clientState (format: "userId:clientState")
          const [userId] = (notification.clientState || "").split(":");
          if (!userId) {
            logger.warn("No userId in notification clientState");
            continue;
          }

          // Verify the subscription exists and client state matches
          const subscriptionDoc = await db
            .collection("Users")
            .doc(userId)
            .collection("CalendarSubscriptions")
            .doc("microsoft")
            .get();

          if (!subscriptionDoc.exists) {
            logger.warn(`No Microsoft subscription found for user ${userId}`);
            continue;
          }

          // Get user settings
          const userDoc = await db.collection("Users").doc(userId).get();
          const userData = userDoc.data();

          if (!userData?.settings?.calendarSettings?.microsoft?.enabled) {
            logger.info(`Microsoft Calendar sync not enabled for user ${userId}`);
            continue;
          }

          const projectId = userData.settings?.defaultProjectId || userData.settings?.calendarSettings?.microsoft?.defaultProjectId;
          if (!projectId) {
            logger.warn(`No default project ID for user ${userId}`);
            continue;
          }

          // Get user's autoJoinBot setting
          const autoJoinBot = userData?.settings?.autoJoinBot !== false; // Default to true for backward compatibility

          // Handle deletion
          if (notification.changeType === "deleted") {
            const eventId = notification.resourceData?.id;
            if (eventId) {
              const odtId = generateOdtId(eventId, userId);
              const meetingDoc = await db
                .collection("ScheduledMeetings")
                .doc(odtId)
                .get();

              if (meetingDoc.exists) {
                const data = meetingDoc.data();
                if (data?.cloudTaskName) {
                  await cancelScheduledTask(data.cloudTaskName);
                }
                await meetingDoc.ref.update({
                  status: "cancelled",
                  "metadata.updatedAt": FieldValue.serverTimestamp(),
                });
              }
            }
            continue;
          }

          // For created/updated events, fetch the full event data
          const eventId = notification.resourceData?.id;
          if (!eventId) {
            logger.warn("No event ID in notification");
            continue;
          }

          const graphClient = await getAuthenticatedGraphClient(
            userId,
            microsoftClientId.value(),
            microsoftClientSecret.value()
          );

          if (!graphClient) {
            logger.warn(`No valid Graph client for user ${userId}`);
            continue;
          }

          const event = await graphClient
            .api(`/me/events/${eventId}`)
            .select("id,subject,start,end,onlineMeeting,isOnlineMeeting,isCancelled")
            .get();

          await syncMicrosoftEventsToDb([event], userId, projectId, undefined, autoJoinBot);
        } catch (error) {
          logger.error("Error processing Microsoft notification", {
            error: error instanceof Error ? error.message : String(error),
            notification,
          });
        }
      }
    } catch (error) {
      logger.error("Error in Microsoft Calendar webhook", {
        error: error instanceof Error ? error.message : String(error),
      });
      // Don't return error status - Microsoft will retry
    }
  }
);
