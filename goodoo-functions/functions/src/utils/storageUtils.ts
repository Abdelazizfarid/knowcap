import { getStorageInstance } from "./firebaseAdmin";
import * as logger from "firebase-functions/logger";

/**
 * Generates a public-facing URL for a file in Firebase Storage.
 * - In a production environment, it returns a short-lived signed URL.
 * - In an emulator environment, it returns a base64 data URL.
 * This is necessary because emulators may not support signed URLs.
 *
 * @param filePath The full path to the file in the storage bucket.
 * @returns A promise that resolves to the public URL (either signed or data URL).
 */
export async function getPublicFileUrl(filePath: string): Promise<string> {
  const bucket = getStorageInstance().bucket();
  const file = bucket.file(filePath);

  const isEmulator = process.env.FUNCTIONS_EMULATOR === "true";

  if (isEmulator) {
    logger.info(
      `Running in emulator mode. Generating data URL for ${filePath}.`,
    );
    try {
      const [metadata] = await file.getMetadata();
      const [fileBuffer] = await file.download();

      const contentType = metadata.contentType || "application/octet-stream";
      const base64Data = fileBuffer.toString("base64");

      return `data:${contentType};base64,${base64Data}`;
    } catch (error) {
      logger.error(
        `Failed to generate data URL for ${filePath} in emulator:`,
        error,
      );
      throw new Error(`Emulator failed to create data URL for ${filePath}.`);
    }
  } else {
    const [url] = await file.getSignedUrl({
      action: "read",
      expires: Date.now() + 15 * 60 * 1000, // 15-minute expiry
    });
    return url;
  }
}
