import { onCall } from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";
import { getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { Stripe } from "stripe";
import { defineSecret } from "firebase-functions/params";
import axios from "axios";
import JSZip from "jszip";

const stripeApiKey = defineSecret("STRIPE_API_KEY");

const getStripeClient = () => new Stripe(stripeApiKey.value(), { apiVersion: "2025-07-30.basil" });

interface GetInvoicesAsZipRequest {
  auth?: {
    uid: string;
  };
  data: {
    invoiceIds: string[];
  };
}

export const getInvoicesAsZip = onCall(
  { secrets: [stripeApiKey], minInstances: 0, memory: "1GiB", timeoutSeconds: 120 },
  async (request: GetInvoicesAsZipRequest) => {
    if (!request.auth) {
      throw new Error("Authentication required.");
    }
    const { uid } = request.auth;
    const { invoiceIds } = request.data;

    if (!invoiceIds || !Array.isArray(invoiceIds) || invoiceIds.length === 0) {
      throw new Error("Missing or invalid invoiceIds.");
    }

    const db = getFirestore();
    const storage = getStorage();
    const stripe = getStripeClient();
    const userRef = db.collection("Users").doc(uid);

    try {
      const userDoc = await userRef.get();
      const stripeCustomerId = userDoc.data()?.stripeCustomerId;

      if (!stripeCustomerId) {
        throw new Error("User has no Stripe customer ID.");
      }

      // 1. Verify and fetch all invoices
      const invoicePromises = invoiceIds.map(async (invoiceId) => {
        const invoice = await stripe.invoices.retrieve(invoiceId);
        if (invoice.customer !== stripeCustomerId) {
          throw new Error(`Invoice ${invoiceId} does not belong to this user.`);
        }
        if (!invoice.invoice_pdf) {
          throw new Error(`Invoice ${invoiceId} PDF is not available.`);
        }
        return invoice;
      });

      const invoices = await Promise.all(invoicePromises);

      // 2. Download all invoice PDFs
      const pdfPromises = invoices.map(invoice =>
        axios.get(invoice.invoice_pdf!, { responseType: 'arraybuffer' })
      );
      const pdfResponses = await Promise.all(pdfPromises);

      // 3. Create a zip file
      const zip = new JSZip();
      pdfResponses.forEach((response, index) => {
        const invoice = invoices[index];
        zip.file(`invoice-${invoice.number || invoice.id}.pdf`, response.data);
      });

      const zipBuffer = await zip.generateAsync({ type: "nodebuffer" });

      // 4. Upload the zip file to Firebase Storage
      const bucket = storage.bucket();
      const zipFileName = `invoices-${uid}-${Date.now()}.zip`;
      const filePath = `temp_invoices/${uid}/${zipFileName}`;
      const file = bucket.file(filePath);

      await file.save(zipBuffer, {
        metadata: {
          contentType: "application/zip",
        },
      });

      // 5. Generate a signed URL for the zip file
      const [url] = await file.getSignedUrl({
        action: "read",
        expires: Date.now() + 15 * 60 * 1000, // 15 minutes
      });

      return { success: true, url };

    } catch (error) {
      logger.error("Error creating invoices zip:", error);
      throw new Error(`Failed to create invoices zip: ${error instanceof Error ? error.message : "Unknown error"}`);
    }
  }
);