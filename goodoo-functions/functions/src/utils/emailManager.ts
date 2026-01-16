/**
 * Manages fetching email templates from Firestore and sending them via SendGrid.
 */
import * as logger from "firebase-functions/logger";
import { getFirestoreInstance } from "./firebaseAdmin";
import mustache from "mustache";
import sgMail from "@sendgrid/mail";
import { defineSecret } from "firebase-functions/params";

// Define the SendGrid API key as a secret
const sendGridApiKey = defineSecret("SENDGRID_API_KEY");

// Disable HTML escaping in mustache
mustache.escape = (text) => text;

interface EmailTemplate {
  subject: string;
  htmlBody: string;
  // Optional sender details, defaults can be used if not provided
  senderName?: string;
  senderEmail?: string;
}

/**
 * Fetches an email template from Firestore, renders it with variables, and sends it.
 *
 * @param templateName The name of the email template document in the 'Templates' collection.
 * @param recipientEmail The email address of the recipient.
 * @param variables An object containing key-value pairs for template replacement.
 * @returns A promise that resolves when the email is sent.
 */
export async function sendEmailFromTemplate(
  templateName: string,
  recipientEmail: string,
  variables: Record<string, any> = {},
): Promise<void> {
  const db = getFirestoreInstance();
  try {
    // 1. Initialize SendGrid
    sgMail.setApiKey(sendGridApiKey.value());

    // 2. Fetch the main template document to get the active version ID
    const templateDocRef = db.collection("Templates").doc(templateName);
    const templateDoc = await templateDocRef.get();

    if (!templateDoc.exists) {
      throw new Error(`Template container for "${templateName}" not found.`);
    }

    const activeVersionId = templateDoc.data()?.activeVersion;
    if (!activeVersionId) {
      throw new Error(
        `Template "${templateName}" does not have an active version set.`,
      );
    }

    // 3. Fetch the active version of the template
    const versionDocRef = templateDocRef
      .collection("versions")
      .doc(activeVersionId);
    const versionDoc = await versionDocRef.get();

    if (!versionDoc.exists) {
      throw new Error(
        `Active template version "${activeVersionId}" not found for template "${templateName}".`,
      );
    }

    const template = versionDoc.data() as EmailTemplate;

    // 4. Render the template using mustache
    const subject = mustache.render(template.subject, variables);
    const html = mustache.render(template.htmlBody, variables);

    // 5. Construct the email message
    const msg = {
      to: recipientEmail,
      from: {
        email: template.senderEmail || "noreply@goodo.ai", // Default sender
        name: template.senderName || "Goodo AI",
      },
      subject: subject,
      html: html,
    };

    // 6. Send the email
    await sgMail.send(msg);

    logger.info(
      `Successfully sent email from template "${templateName}" (version ${activeVersionId}) to ${recipientEmail}.`,
    );
  } catch (error) {
    logger.error(
      `Failed to send email from template "${templateName}" to ${recipientEmail}:`,
      error,
    );
    // Re-throw to allow the calling function to handle the error if needed
    throw error;
  }
}
