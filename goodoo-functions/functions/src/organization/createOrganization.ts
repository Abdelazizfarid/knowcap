import { HttpsError, onCall } from "firebase-functions/v2/https";
import { logger } from "firebase-functions/v2";
import { getFirestoreInstance } from "../utils/firebaseAdmin";
import { FieldValue } from "firebase-admin/firestore";
import { Stripe } from "stripe";
import { defineSecret, defineString } from "firebase-functions/params";
import { v4 as uuidv4 } from "uuid";

const stripeApiKey = defineSecret("STRIPE_API_KEY");
const checkoutSuccessUrl = defineString("CHECKOUT_SUCCESS_URL", {
  default: "https://app.knowcap.ai/organization/success",
  description: "The URL to redirect to after successful checkout",
});
const checkoutCancelUrl = defineString("CHECKOUT_CANCEL_URL", {
  default: "https://app.knowcap.ai/organization/cancel",
  description: "The URL to redirect to after canceled checkout",
});

const getStripeClient = () =>
  new Stripe(stripeApiKey.value(), { apiVersion: "2025-07-30.basil" });

interface CreateOrganizationRequest {
  auth?: {
    uid: string;
  };
  data: {
    name: string;
    description?: string;
    planId: string; // The plan to subscribe to (must be a paid plan)
  };
}

export const createOrganization = onCall(
  {
    timeoutSeconds: 60,
    secrets: [stripeApiKey],
    memory: "1GiB",
  },
  async (request: CreateOrganizationRequest) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Authentication required");
    }

    const { uid } = request.auth;
    const { name, description, planId } = request.data;

    if (!name || !planId) {
      throw new HttpsError("invalid-argument", "Organization name and planId are required");
    }

    const db = getFirestoreInstance();

    try {
      // 1. Fetch user data
      const userDocRef = db.collection("Users").doc(uid);
      const userDoc = await userDocRef.get();

      if (!userDoc.exists) {
        throw new HttpsError("not-found", "User not found");
      }

      const userData = userDoc.data();
      const displayName = userData?.displayName || "";
      const email = userData?.email || "";
      const nameParts = displayName.split(" ");
      const firstName = nameParts[0] || "";
      const lastName = nameParts.slice(1).join(" ") || "";

      // 2. Validate the plan exists and is a paid plan
      const planDoc = await db.collection("Plans").doc(planId).get();
      if (!planDoc.exists) {
        throw new HttpsError("not-found", `Plan ${planId} not found`);
      }

      const planData = planDoc.data();
      if (!planData?.stripePriceId) {
        throw new HttpsError("invalid-argument", "Cannot create organization with a free plan. Use the default organization instead.");
      }

      // 3. Create the organization document (status will be pending until payment)
      const organizationRef = db.collection("Organizations").doc();
      const now = FieldValue.serverTimestamp();
      const domainVerificationCode = `goodoo-site-verification=${uuidv4()}`;

      await organizationRef.set({
        name,
        description: description || "",
        ownedBy: uid,
        members: [uid],
        type: "paid",
        status: "pending_payment", // Will be updated to "active" after successful payment
        verifiedDomains: [], // Initialize as empty. Domains must be verified via DNS.
        domainVerificationCode,
        metadata: {
          createdAt: now,
          updatedAt: now,
          createdBy: uid,
        },
      });

      // 4. Create member document in subcollection
      const memberRef = organizationRef.collection("Members").doc(uid);
      await memberRef.set({
        email,
        firstName,
        lastName,
        role: "owner",
        membershipType: "internal", // Owner is always internal
        userId: uid,
      });

      // 5. Create a Stripe customer for the organization
      const stripe = getStripeClient();
      const customer = await stripe.customers.create({
        email: email,
        name: name,
        metadata: {
          firebaseUID: uid,
          organizationId: organizationRef.id,
        },
      });

      // 6. Create a Stripe checkout session for the subscription
      const checkoutSession = await stripe.checkout.sessions.create({
        customer: customer.id,
        mode: "subscription",
        line_items: [
          {
            price: planData.stripePriceId,
            quantity: 1,
          },
        ],
        success_url: `${checkoutSuccessUrl.value()}?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: checkoutCancelUrl.value(),
        metadata: {
          firebaseUID: uid,
          organizationId: organizationRef.id,
          planId: planId,
        },
      });

      // 7. Update organization with Stripe customer ID
      await organizationRef.update({
        stripeCustomerId: customer.id,
        "metadata.updatedAt": FieldValue.serverTimestamp(),
      });

      logger.info(`Organization ${organizationRef.id} created by user ${uid} with checkout session ${checkoutSession.id}`);

      return {
        success: true,
        organizationId: organizationRef.id,
        checkoutUrl: checkoutSession.url,
      };
    } catch (error) {
      logger.error("Error creating organization", {
        error: error instanceof Error ? error.message : String(error),
        userId: uid,
      });

      if (error instanceof HttpsError) {
        throw error;
      }

      throw new HttpsError(
        "internal",
        `Failed to create organization: ${
          error instanceof Error ? error.message : "Unknown error"
        }`
      );
    }
  }
);
