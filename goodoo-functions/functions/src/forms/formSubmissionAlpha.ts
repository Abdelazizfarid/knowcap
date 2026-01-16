import { onRequest } from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";
import { getFirestore } from "firebase-admin/firestore";
import { SendMailClient } from "zeptomail";
import { defineSecret, defineString } from "firebase-functions/params";

const zohoZeptomailApiKey = defineSecret("ZOHO_ZEPTOMAIL_API_KEY");
const internalEmail = defineString("INTERNAL_EMAIL");

const createEmailTemplate = (title: string, content: string) => `
<!DOCTYPE html>
<html>
<head>
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Sora:wght@400;500;600;700&display=swap');
  </style>
</head>
<body style="margin: 0; padding: 0; background-color: #F7FAFF; font-family: 'Sora', ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, Ubuntu, Cantarell, Noto Sans, 'Helvetica Neue', Arial, sans-serif;">
  <table border="0" cellpadding="0" cellspacing="0" width="100%">
    <tr>
      <td style="padding: 40px 0;">
        <table align="center" border="0" cellpadding="0" cellspacing="0" width="600" style="background-color: #FFFFFF; border-radius: 12px; box-shadow: 0 10px 30px -10px rgba(39, 140, 255, 0.25);">
          <tr>
            <td align="center" style="padding: 48px 0 40px 0; background: linear-gradient(135deg, #9B59D0 0%, #278CFF 100%); border-radius: 12px 12px 0 0;">
              <h1 style="color: #FFFFFF; font-size: 28px; font-weight: 700; margin: 0; font-family: 'Sora', sans-serif;">${title}</h1>
            </td>
          </tr>
          <tr>
            <td style="padding: 48px 40px;">
              <table border="0" cellpadding="0" cellspacing="0" width="100%">
                <tr>
                  <td style="color: #0A1E3D; font-size: 16px; line-height: 28px; font-weight: 400;">
                    ${content}
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding: 32px 40px; background-color: #F4F8FF; border-radius: 0 0 12px 12px;">
              <table border="0" cellpadding="0" cellspacing="0" width="100%">
                <tr>
                  <td style="color: #6B7C93; font-size: 14px; font-weight: 400;" width="100%">
                    &copy; smetools, 2025
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
`;

export const formSubmissionAlpha = onRequest({ secrets: [zohoZeptomailApiKey], cors: true, memory: "1GiB" }, async (req, res) => {
  logger.info("formSubmissionAlpha function triggered");
  logger.info("Request body:", JSON.stringify(req.body, null, 2));

  const url = "api.zeptomail.com/";
  const token = zohoZeptomailApiKey.value();

  logger.info(`Initializing SendMailClient with URL: ${url}`);
  if (!token) {
    logger.error("Zeptomail API key (ZOHO_ZEPTOMAIL_API_KEY) is not available.");
  } else {
    logger.info("Zeptomail API key is available.");
  }

  const client = new SendMailClient({ url, token });

  if (req.method !== "POST") {
    logger.warn("Method not allowed:", req.method);
    res.status(405).send("Method Not Allowed");
    return;
  }

  const { fullName, workEmail, companyName, linkedinURL } = req.body;

  if (!fullName || !workEmail || !companyName) {
    logger.warn("Request received with missing data.");
    res.status(400).send("Missing required fields.");
    return;
  }

  try {
    logger.info("Adding submission to Firestore");
    const db = getFirestore();
    const submission = {
      fullName,
      workEmail,
      companyName,
      linkedinURL,
      src: "alpha",
      createdAt: new Date(),
    };

    await db.collection("FormSubmissions").add(submission);
    logger.info("Submission added to Firestore successfully");

    try {
      logger.info("Preparing to send transactional email to submitter...");
      const toSubmitterContent = `
        <p style="margin: 0 0 24px 0; font-size: 18px; font-weight: 500; color: #0A1E3D;">Hi ${fullName},</p>
        <p style="margin: 0 0 24px 0; color: #0A1E3D;">Thank you for your interest in smetools. We have received your submission and will be in touch shortly.</p>
        <p style="margin: 0; color: #0A1E3D;">Best,<br/><span style="font-weight: 600;">The smetools Team</span></p>
      `;
      const submitterMailOptions = {
        from: {
          address: "hello@smetools.io",
          name: "smetools",
        },
        to: [
          {
            email_address: {
              address: workEmail,
              name: fullName,
            },
          },
        ],
        subject: "Thank you for your submission!",
        htmlbody: createEmailTemplate("Thank You!", toSubmitterContent),
      };
      logger.info("Submitter email options:", JSON.stringify(submitterMailOptions, null, 2));
      const submitterEmailResponse = await client.sendMail(submitterMailOptions);
      logger.info("Submitter email sent successfully. Response:", JSON.stringify(submitterEmailResponse, null, 2));
    } catch (error: any) {
      logger.error("Error sending email to submitter:", error);
      if (error.response) {
        logger.error("Error response from Zeptomail:", JSON.stringify(error.response, null, 2));
      }
      if (error.stack) {
        logger.error("Error stack:", error.stack);
      }
    }

    try {
      logger.info("Preparing to send notification email to internal team...");
      const toInternalContent = `
        <p style="margin: 0 0 32px 0; font-size: 18px; font-weight: 500; color: #0A1E3D;">A new form has been submitted:</p>
        <div style="background-color: #F7FAFF; border-radius: 8px; padding: 24px; border: 1px solid #D8E2F0;">
          <div style="margin: 0 0 16px 0;">
            <span style="font-weight: 600; color: #278CFF; font-size: 14px; text-transform: uppercase; letter-spacing: 0.5px;">Full Name</span>
            <p style="margin: 4px 0 0 0; color: #0A1E3D; font-size: 16px;">${fullName}</p>
          </div>
          <div style="margin: 0 0 16px 0;">
            <span style="font-weight: 600; color: #278CFF; font-size: 14px; text-transform: uppercase; letter-spacing: 0.5px;">Work Email</span>
            <p style="margin: 4px 0 0 0; color: #0A1E3D; font-size: 16px;">${workEmail}</p>
          </div>
          <div style="margin: 0 0 ${linkedinURL ? "16px" : "0"} 0;">
            <span style="font-weight: 600; color: #278CFF; font-size: 14px; text-transform: uppercase; letter-spacing: 0.5px;">Company Name</span>
            <p style="margin: 4px 0 0 0; color: #0A1E3D; font-size: 16px;">${companyName}</p>
          </div>
          ${linkedinURL ? `<div style="margin: 0;">
            <span style="font-weight: 600; color: #278CFF; font-size: 14px; text-transform: uppercase; letter-spacing: 0.5px;">LinkedIn URL</span>
            <p style="margin: 4px 0 0 0; color: #0A1E3D; font-size: 16px;"><a href="${linkedinURL}" style="color: #278CFF; text-decoration: underline;">${linkedinURL}</a></p>
          </div>` : ""}
        </div>
      `;
      const internalMailOptions = {
        from: {
          address: "hello@smetools.io",
          name: "smetools",
        },
        to: [
          {
            email_address: {
              address: internalEmail.value(),
              name: "smetools Internal",
            },
          },
        ],
        subject: "New Alpha Form Submission",
        htmlbody: createEmailTemplate("New Submission", toInternalContent),
      };
      logger.info("Internal email options:", JSON.stringify(internalMailOptions, null, 2));
      const internalEmailResponse = await client.sendMail(internalMailOptions);
      logger.info("Internal email sent successfully. Response:", JSON.stringify(internalEmailResponse, null, 2));
    } catch (error: any) {
      logger.error("Error sending email to internal team:", error);
      if (error.response) {
        logger.error("Error response from Zeptomail:", JSON.stringify(error.response, null, 2));
      }
      if (error.stack) {
        logger.error("Error stack:", error.stack);
      }
    }

    res.status(200).send("Submission successful.");
  } catch (error: any) {
    logger.error("Error processing form submission:", error);
    if (error.stack) {
      logger.error("Error stack:", error.stack);
    }
    res.status(500).send("An internal error occurred.");
  }
});