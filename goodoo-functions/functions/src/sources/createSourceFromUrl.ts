/**
 * Firebase onCall function to create sources from a list of URLs.
 */
import { HttpsError, onCall } from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";
import { getFirestoreInstance } from "../utils/firebaseAdmin";
import { FieldValue } from "firebase-admin/firestore";
import { hasSufficientCredits } from "../utils/limitation";
import puppeteer from "puppeteer-extra";
import StealthPlugin from "puppeteer-extra-plugin-stealth";

// Use the stealth plugin
puppeteer.use(StealthPlugin());

interface CreateSourceFromUrlRequest {
  auth?: {
    uid: string;
  };
  data: {
    projectId: string;
    urls: string[];
  };
}

export const createSourceFromUrl = onCall(
  {
    timeoutSeconds: 60,
    memory: "1GiB",
  },
  async (request: CreateSourceFromUrlRequest) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Authentication required.");
    }

    const { uid } = request.auth;
    const { projectId, urls } = request.data;

    if (!projectId || !urls || !Array.isArray(urls) || urls.length === 0) {
      throw new HttpsError(
        "invalid-argument",
        "Missing or invalid parameters: projectId and urls are required.",
      );
    }

    const db = getFirestoreInstance();

    try {
      // Check credits before proceeding
      const projectDoc = await db.collection("Projects").doc(projectId).get();
      const projectData = projectDoc.data();
      if (projectData?.status === "archived" || projectData?.status === "deleted") {
        throw new HttpsError(
          "failed-precondition",
          `Cannot perform this action because the project is ${projectData.status}.`
        );
      }

      const organizationId = projectData?.organizationId;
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

      const batch = db.batch();
      const sourcesRef = db
        .collection("Projects")
        .doc(projectId)
        .collection("Sources");
      const createdSourcesIds: string[] = [];

      for (const url of urls) {
        try {
          const processedUrl =
            url.startsWith("http://") || url.startsWith("https://")
              ? url
              : `https://${url}`;
          const newSourceRef = sourcesRef.doc();
          const isYoutubeUrl =
            processedUrl.includes("youtube.com") ||
            processedUrl.includes("youtu.be");

          let title = processedUrl;
          if (!isYoutubeUrl) {
            try {
              const browser = await puppeteer.launch({ args: ["--no-sandbox"] });
              const page = await browser.newPage();
              await page.goto(processedUrl, { waitUntil: "networkidle2" });
              title = await page.title();
              await browser.close();
            } catch (e) {
              logger.error(`Could not get title for ${processedUrl}`, e);
            }
          }

          const sourceData = {
            type: isYoutubeUrl ? "youtube" : "url",
            url: processedUrl,
            title: title, // Placeholder title
            description: "", // Placeholder description
            status: "analyzing", // This will trigger the analysis function
            privacy: "public",
            metadata: {
              createdBy: uid,
              createdByOG: uid,
              createdAt: FieldValue.serverTimestamp(),
              updatedAt: FieldValue.serverTimestamp(),
            },
          };

          batch.set(newSourceRef, sourceData);
          createdSourcesIds.push(newSourceRef.id);
        } catch (error) {
          logger.error(`Error processing URL: ${url}`, error);
          // Continue to next URL
        }
      }

      await batch.commit();

      logger.info(
        `Created ${createdSourcesIds.length} sources from URLs for project ${projectId}.`,
      );

      return { success: true, sourceIds: createdSourcesIds };
    } catch (error) {
      logger.error(
        `Failed to create source from URL in project ${projectId}:`,
        error,
      );
      if (error instanceof HttpsError) {
        throw error;
      }
      throw new HttpsError("internal", "Failed to create source from URL.");
    }
  },
);
