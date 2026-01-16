/**
 * Cloud Tasks helper functions for scheduling meeting bot joins
 */

import { CloudTasksClient, protos } from "@google-cloud/tasks";
import { logger } from "firebase-functions/v2";
import { getFirebaseAdminApp } from "../../utils/firebaseAdmin";

// Initialize Cloud Tasks client
let tasksClient: CloudTasksClient | null = null;

function getCloudTasksClient(): CloudTasksClient {
  if (!tasksClient) {
    tasksClient = new CloudTasksClient();
  }
  return tasksClient;
}

/**
 * Get the Cloud Tasks queue path
 */
function getQueuePath(location: string, queueName: string): string {
  const app = getFirebaseAdminApp();
  const projectId = app.options.projectId || "knowcap-ai";
  return `projects/${projectId}/locations/${location}/queues/${queueName}`;
}

/**
 * Sanitize a string to be used as a Cloud Task ID
 * Cloud Task IDs can only contain letters, numbers, hyphens, and underscores
 * and must be between 1 and 500 characters
 * We use base64url encoding to safely encode any string
 */
function sanitizeTaskId(id: string): string {
  // Convert to base64, then make it URL-safe (base64url)
  const base64 = Buffer.from(id).toString("base64");
  // Replace + with -, / with _, and remove = padding
  let sanitized = base64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, "");
  
  // Cloud Task ID limit is 500 characters. Reserve space for prefix "meeting-" (8 chars),
  // timestamp (~13 chars), and separators (2 chars) = ~23 chars
  const maxLength = 500 - 23;
  if (sanitized.length > maxLength) {
    // If too long, truncate it
    sanitized = sanitized.substring(0, maxLength);
  }
  
  return sanitized;
}

/**
 * Schedule a Cloud Task to join a meeting at a specific time
 */
export async function scheduleJoinMeetingTask(
  scheduledMeetingId: string,
  executeTime: Date,
  location: string = "us-central1",
  queueName: string = "meeting-auto-join"
): Promise<string> {
  const client = getCloudTasksClient();
  const app = getFirebaseAdminApp();
  const projectId = app.options.projectId || "knowcap-ai";

  const queuePath = getQueuePath(location, queueName);

  // The URL of the Cloud Function that will execute the join
  const url = `https://${location}-${projectId}.cloudfunctions.net/executeScheduledMeetingJoin`;

  const task: protos.google.cloud.tasks.v2.ITask = {
    httpRequest: {
      httpMethod: "POST",
      url,
      headers: {
        "Content-Type": "application/json",
      },
      body: Buffer.from(
        JSON.stringify({
          scheduledMeetingId,
        })
      ).toString("base64"),
      oidcToken: {
        serviceAccountEmail: `${projectId}@appspot.gserviceaccount.com`,
        audience: url,
      },
    },
    scheduleTime: {
      seconds: Math.floor(executeTime.getTime() / 1000),
    },
  };

  // Create a unique task ID by sanitizing the scheduledMeetingId
  // Cloud Task IDs can only contain letters, numbers, hyphens, and underscores
  const sanitizedMeetingId = sanitizeTaskId(scheduledMeetingId);
  const taskId = `meeting-${sanitizedMeetingId}-${Date.now()}`;
  const taskName = `${queuePath}/tasks/${taskId}`;
  task.name = taskName;

  try {
    const [response] = await client.createTask({
      parent: queuePath,
      task,
    });

    logger.info(`Scheduled Cloud Task for meeting join`, {
      scheduledMeetingId,
      taskName: response.name,
      executeTime: executeTime.toISOString(),
    });

    return response.name || taskName;
  } catch (error) {
    logger.error(`Failed to schedule Cloud Task for meeting join`, {
      scheduledMeetingId,
      error: error instanceof Error ? error.message : String(error),
    });
    throw error;
  }
}

/**
 * Cancel a scheduled Cloud Task
 */
export async function cancelScheduledTask(taskName: string): Promise<void> {
  if (!taskName) {
    logger.warn("No task name provided for cancellation");
    return;
  }

  const client = getCloudTasksClient();

  try {
    await client.deleteTask({ name: taskName });
    logger.info(`Cancelled Cloud Task`, { taskName });
  } catch (error: unknown) {
    // Task might already be executed or deleted
    const grpcError = error as { code?: number };
    if (grpcError.code === 5) {
      // NOT_FOUND
      logger.info(`Cloud Task not found (may have already executed)`, { taskName });
    } else {
      logger.error(`Failed to cancel Cloud Task`, {
        taskName,
        error: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  }
}

/**
 * Reschedule a Cloud Task to a new time
 */
export async function rescheduleTask(
  oldTaskName: string,
  scheduledMeetingId: string,
  newExecuteTime: Date,
  location: string = "us-central1",
  queueName: string = "meeting-auto-join"
): Promise<string> {
  // Cancel the old task first
  await cancelScheduledTask(oldTaskName);

  // Schedule a new task
  return scheduleJoinMeetingTask(
    scheduledMeetingId,
    newExecuteTime,
    location,
    queueName
  );
}
