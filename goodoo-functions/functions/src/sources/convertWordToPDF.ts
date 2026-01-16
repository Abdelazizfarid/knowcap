import { onObjectFinalized } from "firebase-functions/v2/storage";
import * as logger from "firebase-functions/logger";
import { getStorageInstance } from "../utils/firebaseAdmin";
import puppeteer from "puppeteer-core";
import chromium from "@sparticuz/chromium";
import mammoth from "mammoth";
import path from "path";

async function downloadFile(filePath: string): Promise<Buffer> {
    const bucket = getStorageInstance().bucket();
    const file = bucket.file(filePath);
    const [buffer] = await file.download();
    return buffer;
}

async function uploadFile(filePath: string, fileBuffer: Buffer): Promise<void> {
    const bucket = getStorageInstance().bucket();
    const file = bucket.file(filePath);
    await file.save(fileBuffer, {
        contentType: "application/pdf",
    });
}

export const convertWordToPDF = onObjectFinalized(
  { memory: "1GiB", timeoutSeconds: 120, minInstances: 0, cpu: 1 },
  async (event) => {
    const filePath = event.data.name;
    const contentType = event.data.contentType || "";

    const isWordDocument = contentType.startsWith("application/vnd.openxmlformats-officedocument.wordprocessingml.document") || contentType.startsWith("application/msword");
    const isCorrectPath = filePath.startsWith("projects/");

    if (!isWordDocument || !isCorrectPath) {
        logger.info(`File ${filePath} is not a word document or not in the correct path. Skipping.`);
        return;
    }

    const parsedPath = path.parse(filePath);
    const pdfPath = path.join(parsedPath.dir, `${parsedPath.name}.pdf`);

    let browser;
    try {
      const wordBuffer = await downloadFile(filePath);
      const { value: htmlContent } = await mammoth.convertToHtml({ buffer: wordBuffer });

      if (!htmlContent) {
        logger.warn(`File ${filePath} has no content to convert to PDF.`);
        throw new Error("File has no content to convert to PDF.");
      }

      browser = await puppeteer.launch({
        args: chromium.args,
        defaultViewport: chromium.defaultViewport,
        executablePath: await chromium.executablePath(),
        headless: chromium.headless,
      });
      const page = await browser.newPage();

      await page.setContent(htmlContent, { waitUntil: "networkidle0" });

      const pdfBuffer = await page.pdf({
        format: "A4",
        printBackground: true,
        margin: {
          top: "2cm",
          right: "2cm",
          bottom: "2cm",
          left: "2cm",
        },
      });

      await uploadFile(pdfPath, pdfBuffer);
      
      logger.info(`Successfully converted ${filePath} to ${pdfPath}`);

    } catch (error) {
      logger.error(
        `Failed to generate PDF for ${filePath}:`,
        error,
      );
    } finally {
      if (browser) {
        await browser.close();
      }
    }
  },
);