
import { onCall } from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";
import { getFirestore } from "firebase-admin/firestore";
import { Stripe } from "stripe";
import { defineSecret } from "firebase-functions/params";

const stripeApiKey = defineSecret("STRIPE_API_KEY");

const getStripeClient = () => new Stripe(stripeApiKey.value(), { apiVersion: "2025-07-30.basil" });

interface CreatePortalSessionRequest {
  auth?: {
    uid: string;
  };
  data: {
    organizationId: string; // Required organization ID
    returnUrl: string;
  };
}

export const createPortalSession = onCall(
  { secrets: [stripeApiKey], minInstances: 1, memory: "1GiB" },
  async (request: CreatePortalSessionRequest) => {
    if (!request.auth) {
      throw new Error("Authentication required.");
    }
    const { uid } = request.auth;
    const { organizationId, returnUrl } = request.data;

    if (!organizationId || !returnUrl) {
      throw new Error("Missing organizationId or returnUrl.");
    }

    const db = getFirestore();
    const stripe = getStripeClient();

    const createPortal = async (customerId: string) => {
      return await stripe.billingPortal.sessions.create({
        customer: customerId,
        return_url: returnUrl,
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

      if (!stripeCustomerId) {
        stripeCustomerId = await createNewCustomer();
      }

      let portalSession;
      try {
        portalSession = await createPortal(stripeCustomerId);
      } catch (error: any) {
        if (error.code === "resource_missing" && error.param === "customer") {
          logger.warn("Stripe customer not found for portal, clearing stale ID and creating new one...", { organizationId, stripeCustomerId });
          stripeCustomerId = await createNewCustomer();
          portalSession = await createPortal(stripeCustomerId);
        } else {
          throw error;
        }
      }

      return { url: portalSession.url };
    } catch (error: any) {
      logger.error("Error creating portal session:", error);
      throw new Error(error.message || "Failed to create portal session.");
    }
  }
);
