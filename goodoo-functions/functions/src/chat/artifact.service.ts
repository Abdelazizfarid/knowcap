/**
 * Service for creating and updating artifacts.
 */
import { FieldValue } from "firebase-admin/firestore";
import * as logger from "firebase-functions/logger";
import { v4 as uuidv4 } from "uuid";
import path from "path";
import mustache from "mustache";
import { getStorageInstance } from "../utils/firebaseAdmin";
import { ArtifactSchema, ArtifactUpdateSchema } from "./chat.types";
import { z } from "zod";

/**
 * Saves new artifacts to Firestore.
 * @param db The Firestore instance.
 * @param projectId The ID of the project.
 * @param chatId The ID of the chat.
 * @param aiMessageRef The reference to the AI message document.
 * @param artifactParts The artifact parts from the AI response.
 * @param messageData The data of the original user message.
 * @param publicUrlDetailsMap A map of public URL details for embeddable sources.
 */
export async function saveArtifacts(
  db: FirebaseFirestore.Firestore,
  projectId: string,
  chatId: string,
  aiMessageRef: FirebaseFirestore.DocumentReference,
  artifactParts: (z.infer<typeof ArtifactSchema> & { id: string })[],
  messageData: FirebaseFirestore.DocumentData,
  publicUrlDetailsMap: Map<string, any>,
  visibility_scope: string = "member",
) {
  const trace = `[${chatId}/${aiMessageRef.id}]`;
  logger.info(`${trace} Creating ${artifactParts.length} new artifacts.`);
  const artifactsRef = db.collection("Projects").doc(projectId).collection("Artifacts");
  const tagsRef = db.collection("Projects").doc(projectId).collection("Tags");
  const batch = db.batch();
  const bucket = getStorageInstance().bucket();

  mustache.escape = (text) => text; // Prevent HTML escaping

  for (const artifactPart of artifactParts) {
    const newArtifactRef = artifactsRef.doc(artifactPart.id);
    logger.info(`${trace} Processing artifact part for auto-saving.`, { artifactId: artifactPart.id });

    const artifactContent = artifactPart.content || "";
    const mustacheView: { [key: string]: string } = {};
    const finalPublicUrls: string[] = [];

    const uidsFound = new Set<string>();
    for (const uid of publicUrlDetailsMap.keys()) {
      if (artifactContent.includes(uid)) {
        uidsFound.add(uid);
      }
    }

    if (uidsFound.size > 0) {
      logger.info(`${trace} Found ${uidsFound.size} embeddable sources in artifact ${artifactPart.id}.`);
      for (const uid of uidsFound) {
        const details = publicUrlDetailsMap.get(uid)!;
        try {
          const extension = path.extname(details.originalStoragePath) || ".mp4";
          const randomFileName = `${uuidv4()}${extension}`;
          const newPublicStoragePath = `projects/${projectId}/public/${details.sourceId}/${randomFileName}`;
          const newPublicUrl = `https://storage.googleapis.com/${bucket.name}/${newPublicStoragePath}`;

          const originalFile = bucket.file(details.originalStoragePath);
          const publicFile = bucket.file(newPublicStoragePath);
          const [exists] = await originalFile.exists();

          if (exists) {
            await originalFile.copy(publicFile);
            await publicFile.makePublic();
            mustacheView[`${uid}`] = newPublicUrl;
            finalPublicUrls.push(newPublicUrl);
            logger.info(`${trace} Copied ${details.originalStoragePath} to unique location ${newPublicStoragePath} for artifact ${artifactPart.id}`);
          } else {
            logger.warn(`${trace} Original file ${details.originalStoragePath} not found for copying for UID ${uid}.`);
          }
        } catch (copyError) {
          logger.error(`${trace} Failed to copy source file for public URL from UID ${uid} for artifact ${artifactPart.id}`, { error: copyError, details });
        }
      }
    }

    const dataWithProxy = new Proxy(mustacheView, {
      has: () => true,
      get: (target, prop) => Reflect.has(target, prop) ? Reflect.get(target, prop) : `{{${String(prop)}}}`,
    });
    const finalContent = mustache.render(artifactContent, dataWithProxy);

    const artifactTags = artifactPart.tags || [];
    if (artifactTags.length > 0) {
      for (const tagName of artifactTags) {
        const tagId = tagName.replace(/\//g, "-");
        const tagRef = tagsRef.doc(tagId);
        batch.set(tagRef, { name: tagName, createdAt: FieldValue.serverTimestamp() }, { merge: true });
      }
    }

    batch.set(newArtifactRef, {
      name: artifactPart.title || "Untitled Artifact",
      description: artifactPart.description || "",
      content: finalContent,
      tags: artifactTags,
      usedSourceUrls: finalPublicUrls,
      privacy: "public",
      visibility_scope: visibility_scope,
      version: 1,
      projectId: projectId,
      chatId: chatId,
      messageId: aiMessageRef.id,
      metadata: {
        createdBy: messageData.senderId,
        createdAt: FieldValue.serverTimestamp(),
      },
    });
  }
  await batch.commit();
  logger.info(`${trace} Auto-saved ${artifactParts.length} new artifact(s) for message ${aiMessageRef.id}.`);
}

/**
 * Updates existing artifacts in Firestore.
 * @param db The Firestore instance.
 * @param projectId The ID of the project.
 * @param artifactUpdateParts The artifact update parts from the AI response.
 * @param messageData The data of the original user message.
 * @param aiMessageRef The reference to the AI message document.
 */
export async function updateArtifacts(
  db: FirebaseFirestore.Firestore,
  projectId: string,
  artifactUpdateParts: (z.infer<typeof ArtifactUpdateSchema> & { id: string })[],
  messageData: FirebaseFirestore.DocumentData,
  aiMessageRef: FirebaseFirestore.DocumentReference,
) {
  const trace = `[${aiMessageRef.id}]`;
  logger.info(`${trace} Updating ${artifactUpdateParts.length} artifacts.`);
  for (const updatePart of artifactUpdateParts) {
    const { artifactIdToUpdate, newContent } = updatePart;

    const versionsRef = db.collection("Projects").doc(projectId).collection("Artifacts").doc(artifactIdToUpdate).collection("Versions");
    const latestVersionSnapshot = await versionsRef.orderBy("version", "desc").limit(1).get();

    let prevVersionData;
    let prevVersion = 0;
    let basedOnVersionId = artifactIdToUpdate;

    if (!latestVersionSnapshot.empty) {
      const latestDoc = latestVersionSnapshot.docs[0];
      prevVersionData = latestDoc.data();
      prevVersion = prevVersionData.version;
      basedOnVersionId = latestDoc.id;
    } else {
      const artifactDoc = await db.collection("Projects").doc(projectId).collection("Artifacts").doc(artifactIdToUpdate).get();
      prevVersionData = artifactDoc.data();
      prevVersion = prevVersionData?.version || 1;
    }

    if (prevVersionData) {
      const newVersionNumber = prevVersion + 1;
      const newVersionRef = versionsRef.doc();

      await newVersionRef.set({
        name: prevVersionData.name || prevVersionData.title,
        description: prevVersionData.description,
        tags: prevVersionData.tags,
        content: newContent,
        version: newVersionNumber,
        privacy: "public",
        visibility_scope: prevVersionData.visibility_scope || "member",
        metadata: {
          createdBy: messageData.senderId,
          createdAt: FieldValue.serverTimestamp(),
          basedOnVersionId: basedOnVersionId,
          messageId: aiMessageRef.id,
        },
      });
    }
  }
  logger.info(`${trace} Updated ${artifactUpdateParts.length} artifact(s) with new versions.`);
}
