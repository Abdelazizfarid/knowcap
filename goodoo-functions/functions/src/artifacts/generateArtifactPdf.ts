import { onMessagePublished } from "firebase-functions/v2/pubsub";
import * as logger from "firebase-functions/logger";
import { getFirestoreInstance, getStorageInstance } from "../utils/firebaseAdmin";
import puppeteer from "puppeteer-core";
import chromium from "@sparticuz/chromium";
import { DocumentSnapshot } from "firebase-admin/firestore";

const PDF_GENERATION_TOPIC = "artifact-pdf-generation";

interface PdfGenerationPayload {
  projectId: string;
  artifactId: string;
  versionId?: string; // For v2+ artifacts
  isV1: boolean; // To distinguish between root artifact and versioned artifact
}

const generatePdfLogic = async (snapshot: DocumentSnapshot, projectId: string, artifactId: string, versionId?: string) => {
    const artifactData = snapshot.data();
    const htmlContent = artifactData?.content;

    if (!htmlContent) {
        logger.warn(`Artifact ${versionId || artifactId} has no content. Skipping PDF generation.`);
        await snapshot.ref.update({
            pdfGenerationStatus: "skipped",
            pdfGenerationError: "No content to convert.",
        });
        return;
    }

    let browser;
    try {
        await snapshot.ref.update({ pdfGenerationStatus: "processing" });

        browser = await puppeteer.launch({
            args: chromium.args,
            defaultViewport: chromium.defaultViewport,
            executablePath: await chromium.executablePath(),
            headless: chromium.headless,
        });
        const page = await browser.newPage();
        await page.setContent(htmlContent, { waitUntil: "networkidle0" });

        const pdfBuffer = await page.pdf({ format: "A4", printBackground: true });

        const bucket = getStorageInstance().bucket();
        const pdfFileName = versionId ? `${versionId}.pdf` : "v1.pdf";
        const filePath = `projects/${projectId}/artifacts/${artifactId}/${pdfFileName}`;
        const file = bucket.file(filePath);

        await file.save(pdfBuffer, {
            metadata: {
                contentType: "application/pdf",
                owner: artifactData?.metadata?.createdBy || null,
            },
        });

        logger.info(`Successfully uploaded PDF to ${filePath}`);

        await snapshot.ref.update({
            pdf: {
                path: filePath,
                generatedAt: new Date(),
            },
            pdfGenerationStatus: "completed",
            pdfGenerationError: null,
        });

        logger.info(`Successfully updated document ${snapshot.id} with PDF path.`);
    } catch (error) {
        logger.error(`Failed to generate PDF for document ${snapshot.id}:`, error);
        await snapshot.ref.update({
            pdfGenerationStatus: "failed",
            pdfGenerationError: error instanceof Error ? error.message : "Unknown error",
        });
    } finally {
        if (browser) {
            await browser.close();
        }
    }
};

export const generateArtifactPdf = onMessagePublished(
  {
    topic: PDF_GENERATION_TOPIC,
    memory: "1GiB",
    timeoutSeconds: 120,
    minInstances: 0,
    cpu: 2,
  },
  async (event) => {
    const payload = event.data.message.json as PdfGenerationPayload;
    const { projectId, artifactId, versionId, isV1 } = payload;

    logger.info(`Received PDF generation request for artifact ${artifactId}`, { payload });

    const db = getFirestoreInstance();
    let docRef;

    if (isV1) {
      docRef = db
        .collection("Projects")
        .doc(projectId)
        .collection("Artifacts")
        .doc(artifactId);
    } else if (versionId) {
      docRef = db
        .collection("Projects")
        .doc(projectId)
        .collection("Artifacts")
        .doc(artifactId)
        .collection("Versions")
        .doc(versionId);
    } else {
        logger.error("Invalid payload: missing versionId for non-v1 artifact.", { payload });
        return;
    }

    const docSnapshot = await docRef.get();
    if (!docSnapshot.exists) {
        logger.error(`Artifact document not found at path: ${docRef.path}`);
        return;
    }

    await generatePdfLogic(docSnapshot, projectId, artifactId, versionId);
  }
);