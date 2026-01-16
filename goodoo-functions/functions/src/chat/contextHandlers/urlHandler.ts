import { DocumentData } from "firebase-admin/firestore";
import puppeteer from "puppeteer-core";
import chromium from "@sparticuz/chromium";
import * as logger from "firebase-functions/logger";

/**
 * Handles URL-based sources (youtube, url).
 * For youtube, it returns a media part object.
 * For other URLs, it fetches the content and returns it as text.
 * @param sourceData The Firestore document data of the source.
 * @returns A promise that resolves to a formatted string or a media part object.
 */
export async function handleUrl(sourceData: DocumentData): Promise<string | { media: { url: string; contentType: string } }> {
    const type = sourceData.type;
    const url = sourceData.url;

    if (!url) {
        return "";
    }

    if (type === 'youtube') {
        // As per user instruction for onMessageWritten
        return { media: { url: url, contentType: "video/mp4" } };
    }

    if (type === 'url') {
        let browser;
        try {
            browser = await puppeteer.launch({
                args: chromium.args,
                defaultViewport: chromium.defaultViewport,
                executablePath: await chromium.executablePath(),
                headless: chromium.headless,
            });
            const page = await browser.newPage();
            await page.goto(url, { waitUntil: "networkidle2", timeout: 60000 });
            const content = await page.evaluate(() => document.body.innerText);
            return content;
        } catch (error) {
            logger.error(`Failed to fetch content for URL ${url}`, { error });
            return `Could not fetch content from URL: ${url}`;
        } finally {
            if (browser) {
                await browser.close();
            }
        }
    }

    return "";
}
