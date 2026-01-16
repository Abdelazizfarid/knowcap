
import { onCall } from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";
import { getFirestore } from "firebase-admin/firestore";
import { Stripe } from "stripe";
import { defineSecret } from "firebase-functions/params";

const stripeApiKey = defineSecret("STRIPE_API_KEY");

const getStripeClient = () => new Stripe(stripeApiKey.value(), { apiVersion: "2025-07-30.basil" });

interface GetInvoicePdfUrlRequest {
  auth?: {
    uid: string;
  };
  data: {
    invoiceId: string;
  };
}

export const getInvoicePdfUrl = onCall(
  { secrets: [stripeApiKey], minInstances: 1, memory: "1GiB" },
  async (request: GetInvoicePdfUrlRequest) => {
    if (!request.auth) {
      throw new Error("Authentication required.");
    }
    const { uid } = request.auth;
    const { invoiceId } = request.data;

    if (!invoiceId) {
      throw new Error("Missing invoiceId.");
    }

    const db = getFirestore();
    const stripe = getStripeClient();
    const userRef = db.collection("Users").doc(uid);

    try {
      const userDoc = await userRef.get();
      const stripeCustomerId = userDoc.data()?.stripeCustomerId;

      if (!stripeCustomerId) {
        throw new Error("User has no Stripe customer ID.");
      }

      const invoice = await stripe.invoices.retrieve(invoiceId);

      if (invoice.customer !== stripeCustomerId) {
        throw new Error("Invoice does not belong to this user.");
      }

      if (!invoice.invoice_pdf) {
        throw new Error("Invoice PDF is not available.");
      }

      return { url: invoice.invoice_pdf };
    } catch (error) {
      logger.error("Error getting invoice PDF URL:", error);
      throw new Error("Failed to get invoice PDF URL.");
    }
  }
);
