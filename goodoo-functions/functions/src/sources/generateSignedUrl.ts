/**
 * Firebase onCall function to generate a signed URL for a source file.
 */
import { onCall } from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";
import {
  getFirestoreInstance,
  getStorageInstance,
} from "../utils/firebaseAdmin";
import { MemberRole } from "../project/types";

interface GenerateSignedUrlRequest {
  auth?: {
    uid: string;
  };
  data: {
    projectId: string;
    sourceId: string;
    expiresIn?: number; // Expiry in hours
  };
}

export const generateSignedUrl = onCall(
  {
    timeoutSeconds: 60,
    memory: "1GiB",
  },
  async (request: GenerateSignedUrlRequest) => {
    if (!request.auth) {
      throw new Error("Authentication required.");
    }

    const { uid: userId } = request.auth;
    const { projectId, sourceId, expiresIn } = request.data;

    if (!projectId || !sourceId) {
      throw new Error("Missing required fields: projectId or sourceId.");
    }

    const db = getFirestoreInstance();

    // 1. Verify user permissions
    let memberData: any = null;

    // First, try to find member by document ID
    const memberRef = db
      .collection("Projects")
      .doc(projectId)
      .collection("Members")
      .doc(userId);
    const memberDoc = await memberRef.get();

    if (memberDoc.exists) {
      memberData = memberDoc.data();
    } else {
      // If not found by document ID, try to find by userId property
      const membersQuery = await db
        .collection("Projects")
        .doc(projectId)
        .collection("Members")
        .where("userId", "==", userId)
        .limit(1)
        .get();

      if (!membersQuery.empty) {
        memberData = membersQuery.docs[0].data();
      }
    }

    if (!memberData) {
      throw new Error("User is not a member of the project.");
    }

    const memberRole = memberData?.role as MemberRole;
    const allowedRoles: MemberRole[] = ["owner", "admin", "member"];

    if (!allowedRoles.includes(memberRole)) {
      throw new Error(
        "User does not have permission to generate a signed URL for this source."
      );
    }

    // 2. Get the source document to find the storage path
    const sourceRef = db
      .collection("Projects")
      .doc(projectId)
      .collection("Sources")
      .doc(sourceId);
    const sourceDoc = await sourceRef.get();

    if (!sourceDoc.exists) {
      throw new Error("Source not found.");
    }

    const sourceData = sourceDoc.data();
    let storagePath = sourceData?.storagePath;
    const sourceType = sourceData?.type;

    // If storagePath is not available, construct it based on source type
    if (!storagePath) {
      if (sourceType === "meeting") {
        storagePath = `projects/${projectId}/${sourceId}/meeting.mp4`;
      } else if (sourceType === "recording") {
        storagePath = `projects/${projectId}/${sourceId}/final.webm`;
      } else {
        // This can happen for sources that don't have a direct file, like text inputs.
        throw new Error("Source does not have a file associated with it.");
      }
    }

    // 3. Generate the signed URL
    try {
      const bucket = getStorageInstance().bucket();
      const file = bucket.file(storagePath);

      // Check if the file exists before trying to generate a URL
      const [exists] = await file.exists();
      if (!exists) {
        logger.warn(
          `Storage file not found for source ${sourceId} at path ${storagePath}.`
        );
        throw new Error("The source file could not be found in storage.");
      }

      // Expiry duration in hours
      const twentyFourHours = 24;
      const sevenDays = 7 * 24;
      const thirtyDays = 30 * 24;

      const allowedExpirations = [twentyFourHours, sevenDays, thirtyDays];
      let expirationHours = sevenDays; // Default to 7 days

      if (expiresIn) {
        if (allowedExpirations.includes(expiresIn)) {
          expirationHours = expiresIn;
        } else {
          throw new Error(
            `Invalid 'expiresIn' value. Allowed values are: ${allowedExpirations.join(
              ", "
            )}.`
          );
        }
      }

      const expires = Date.now() + expirationHours * 60 * 60 * 1000;

      const [url] = await file.getSignedUrl({
        action: "read",
        expires,
      });

      logger.info(
        `Generated signed URL for source ${sourceId} in project ${projectId} by user ${userId}.`
      );
      return { success: true, url };
    } catch (error) {
      logger.error(
        `Failed to generate signed URL for source ${sourceId} in project ${projectId}:`,
        error
      );
      throw new Error(
        `Failed to generate signed URL: ${
          error instanceof Error ? error.message : "Unknown error"
        }`
      );
    }
  }
);