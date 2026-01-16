
import { onCall } from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";
import { getFirestore } from "firebase-admin/firestore";
import { Stripe } from "stripe";
import { defineSecret } from "firebase-functions/params";

const stripeApiKey = defineSecret("STRIPE_API_KEY");

// Initialize Stripe
const getStripeClient = () => new Stripe(stripeApiKey.value(), { apiVersion: "2025-07-30.basil" });

interface CreateCheckoutSessionRequest {
  auth?: {
    uid: string;
  };
  data: {
    organizationId: string; // Required organization ID
    priceId: string;
    returnUrl: string;
  };
}

export const createCheckoutSession = onCall(
  { secrets: [stripeApiKey], minInstances: 1, memory: "1GiB" },
  async (request: CreateCheckoutSessionRequest) => {
    if (!request.auth) {
      throw new Error("Authentication required.");
    }
    const { uid } = request.auth;
    const { organizationId, priceId, returnUrl } = request.data;

    if (!organizationId || !priceId || !returnUrl) {
      throw new Error("Missing organizationId, priceId, or returnUrl.");
    }

    const db = getFirestore();
    const stripe = getStripeClient();

    const createSession = async (customerId: string) => {
      return await stripe.checkout.sessions.create({
        payment_method_types: ["card"],
        customer: customerId,
        line_items: [{ price: priceId, quantity: 1 }],
        mode: "subscription",
        allow_promotion_codes: true, // Enable promotion codes
        success_url: returnUrl,
        cancel_url: returnUrl,
        metadata: {
          firebaseUID: uid,
          organizationId: organizationId,
        },
        subscription_data: {
          metadata: {
            firebaseUID: uid,
            organizationId: organizationId,
          }
        },
      });
    };

    try {
      // Verify user is owner or admin of the organization
      const orgMemberRef = db
        .collection("Organizations")
        .doc(organizationId)
        .collection("Members")
        .doc(uid);
      const orgMemberDoc = await orgMemberRef.get();

      if (!orgMemberDoc.exists) {
        throw new Error("You are not a member of this organization.");
      }

      const memberRole = orgMemberDoc.data()?.role;
      if (memberRole !== "owner" && memberRole !== "admin") {
        throw new Error("Only organization owners or admins can manage billing.");
      }

      // Get organization
      const organizationRef = db.collection("Organizations").doc(organizationId);
      const organizationDoc = await organizationRef.get();

      if (!organizationDoc.exists) {
        throw new Error("Organization not found.");
      }

      const organizationData = organizationDoc.data();
      let stripeCustomerId = organizationData?.stripeCustomerId;

      const createNewCustomer = async () => {
        const userDoc = await db.collection("Users").doc(uid).get();
        const customer = await stripe.customers.create({
          email: userDoc.data()?.email,
          name: organizationData?.name,
          metadata: {
            firebaseUID: uid,
            organizationId: organizationId,
          },
        });
        const newId = customer.id;
        await organizationRef.update({ stripeCustomerId: newId });
        return newId;
      };

      // Create Stripe customer if it doesn't exist
      if (!stripeCustomerId) {
        stripeCustomerId = await createNewCustomer();
      }

      let session;
      try {
        session = await createSession(stripeCustomerId);
      } catch (error: any) {
        // If customer is not found (stale ID from different mode), clear it and create new
        if (error.code === "resource_missing" && error.param === "customer") {
          logger.warn("Stripe customer not found, clearing stale ID and creating new one...", { organizationId, stripeCustomerId });
          stripeCustomerId = await createNewCustomer();
          session = await createSession(stripeCustomerId);
        } else {
          throw error;
        }
      }

      if (!session.url) {
        throw new Error("Failed to create checkout session.");
      }

      return { url: session.url };
    } catch (error: any) {
      logger.error("Error creating checkout session:", error);
      throw new Error(error.message || "Failed to create checkout session.");
    }
  }
);
