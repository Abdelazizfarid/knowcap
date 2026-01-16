import * as admin from "firebase-admin";
import { onDocumentCreated } from "firebase-functions/v2/firestore";
import * as logger from "firebase-functions/logger";
import { Stripe } from "stripe";
import { defineSecret } from "firebase-functions/params";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { v4 as uuidv4 } from "uuid";

// Define the Stripe API key as a secret
const stripeApiKey = defineSecret("STRIPE_API_KEY");

// Initialize Firebase Admin if not already initialized
if (!admin.apps.length) {
  admin.initializeApp();
}

const db = admin.firestore();

// Helper to detect if running in Firebase emulator
const isEmulator = () => process.env.FUNCTIONS_EMULATOR === "true";

// Helper to get Stripe client
const getStripeClient = () =>
  new Stripe(stripeApiKey.value(), { apiVersion: "2025-07-30.basil" });

/**
 * Handles the setup of a new user after their document is created in Firestore.
 * This creates a default free organization for the user.
 */
export const onUserCreated = onDocumentCreated(
  {
    document: "Users/{userId}",
    secrets: [stripeApiKey],
    timeoutSeconds: 540,
    memory: "1GiB",
    minInstances: 1,  // Keep warm to prevent cold start delays
  },
  async (event) => {
    try {
      const snapshot = event.data;
      if (!snapshot) {
        logger.info("No data associated with the event. Exiting.");
        return;
      }

      const userData = snapshot.data();
      const userId = event.params.userId;

      // Ensure we only process users with a 'pending' status
      if (userData.status !== "pending") {
        logger.info(`User ${userId} is not in 'pending' status. Skipping.`);
        return;
      }

      const { email, displayName } = userData;
      if (!email) {
        logger.error(`User ${userId} email is required to create an organization.`);
        await snapshot.ref.update({ status: "failed", error: "Missing email" });
        return;
      }

      const userRef = snapshot.ref;

      // 1. Check if user is already a member of an organization
      // This can happen if they were invited before they signed up.
      // We check the 'organizations' array on the user document (if populated by invite acceptance)
      // or query the Organizations collection.
      if (userData.organizations && userData.organizations.length > 0) {
        logger.info(`User ${userId} is already a member of an organization. Skipping default organization creation.`);
        // Ensure status is completed if name is present
        if (displayName && userData.status === "pending") {
           await userRef.update({ status: "completed" });
        }
        return;
      }

      const existingOrgQuery = await db.collection("Organizations")
        .where("members", "array-contains", userId)
        .limit(1)
        .get();

      if (!existingOrgQuery.empty) {
        logger.info(`User ${userId} is found in an existing organization. Skipping default organization creation.`);
         // Sync organizations array if needed
         const orgId = existingOrgQuery.docs[0].id;
         await userRef.update({
           organizations: FieldValue.arrayUnion(orgId),
           defaultOrganizationId: orgId,
           status: "completed"
         });
        return;
      }

      // 1.5 Domain Auto-Join Logic
      const emailDomain = email.split("@")[1];
      if (emailDomain) {
        const domainOrgQuery = await db.collection("Organizations")
          .where("verifiedDomains", "array-contains", emailDomain)
          .limit(1)
          .get();

        if (!domainOrgQuery.empty) {
          const orgDoc = domainOrgQuery.docs[0];
          const orgId = orgDoc.id;
          
          logger.info(`Found organization ${orgId} with verified domain ${emailDomain}. Auto-joining user ${userId}.`);

          // Determine Name for Member
          const firstName = userData.firstName || "";
          const lastName = userData.lastName || "";

          // Add user to organization members array
          await orgDoc.ref.update({
            members: FieldValue.arrayUnion(userId),
            "metadata.updatedAt": FieldValue.serverTimestamp(),
          });

          // Create member document
          await orgDoc.ref.collection("Members").doc(userId).set({
            email,
            firstName,
            lastName,
            role: "member", // Default role for auto-join
            membershipType: "internal", // Auto-joined via verified domain is internal
            userId: userId,
          });

          // Update user document
          await userRef.update({
            defaultOrganizationId: orgId,
            organizations: FieldValue.arrayUnion(orgId),
            status: "completed",
            firstName,
            lastName,
            "metadata.updatedAt": FieldValue.serverTimestamp(),
            flags: { autoJoined: true },
            isNewUser: true,
          });

          logger.info(`User ${userId} successfully auto-joined organization ${orgId}.`);
          return;
        }
      }

      // 2. Fetch the default plan from settings
      const settingsDoc = await db.collection("Global").doc("billing-settings").get();
      const defaultPlanId = settingsDoc.data()?.defaultPlanId;

      if (!defaultPlanId) {
        logger.warn("No default plan is set in /Global/billing-settings. Cannot create organization.");
        await userRef.update({ status: "failed", error: "No default plan configured" });
        return;
      }

      const planDoc = await db.collection("Plans").doc(defaultPlanId).get();
      if (!planDoc.exists) {
        logger.warn(`Default plan document ${defaultPlanId} not found. Cannot create organization.`);
        await userRef.update({ status: "failed", error: `Plan ${defaultPlanId} not found` });
        return;
      }

      const planData = planDoc.data();

      // 3. Determine Name for Org and Member
      const firstName = userData.firstName || "";
      const lastName = userData.lastName || "";

      let orgNameBase = displayName;
      if (!orgNameBase) {
          if (firstName) {
              orgNameBase = `${firstName} ${lastName || ""}`.trim();
          } else {
              orgNameBase = email.split("@")[0];
          }
      }

      const organizationName = `${orgNameBase}'s Organization`;

      // 4. Create a default free organization for the user
      const organizationRef = db.collection("Organizations").doc();
      const domainVerificationCode = `goodoo-site-verification=${uuidv4()}`;

      // 3. Create a Stripe Customer for the organization (skip in emulator)
      // In production, if Stripe fails, we still create the organization
      let stripeCustomerId = null;
      if (!isEmulator()) {
        try {
          const stripe = getStripeClient();
          const customer = await stripe.customers.create({
            email: email,
            name: organizationName,
            metadata: {
              firebaseUID: userId,
              organizationId: organizationRef.id,
            },
          });
          stripeCustomerId = customer.id;
          logger.info(`Created Stripe customer ${stripeCustomerId} for user ${userId}`);
        } catch (stripeError) {
          // Log the error but don't fail the entire organization creation
          logger.error(`Failed to create Stripe customer for user ${userId}:`, stripeError);
          stripeCustomerId = null; // Will be stored as null, can be created later if needed
        }
      } else {
        // Use a placeholder ID for local development
        stripeCustomerId = `emulator_customer_${userId}`;
        logger.info(`Running in emulator mode - skipping Stripe customer creation for user ${userId}`);
      }

      // 4. Set up the next credit refill date (30 days from now)
      const now = new Date();
      const nextRefillDate = new Date(now.setDate(now.getDate() + 30));

      // 5. Create the organization document
      await organizationRef.set({
        name: organizationName,
        description: "Default organization",
        ownedBy: userId,
        members: [userId],
        type: "free",
        stripeCustomerId: stripeCustomerId,
        domainVerificationCode,
        verifiedDomains: [],
        subscription: {
          id: null, // No Stripe subscription for free plan
          planId: defaultPlanId,
          priceId: null, // No Stripe priceId for free plan
          status: "active", // Internal status for the free plan
          current_period_end: null,
          credits: planData?.credits || 0,
          maxCredits: planData?.credits || 0,
          nextCreditRefill: Timestamp.fromDate(nextRefillDate),
        },
        metadata: {
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
          createdBy: userId,
        },
      });

      // 6. Create member document in organization's subcollection
      await organizationRef.collection("Members").doc(userId).set({
        email,
        firstName,
        lastName,
        role: "owner",
        userId: userId,
      });

      // 7. Update the user document with organization reference
      await userRef.update({
        defaultOrganizationId: organizationRef.id,
        organizations: [organizationRef.id],
        status: "completed",  // Always set to completed - profile dialog will handle missing name
        firstName,
        lastName,
        "metadata.updatedAt": FieldValue.serverTimestamp(),
      });

      logger.info(`User ${userId} successfully set up with default organization ${organizationRef.id}${stripeCustomerId ? ` and Stripe customer ${stripeCustomerId}` : ' (Stripe customer creation skipped or failed)'}.`);
    } catch (error) {
      logger.error(`Error setting up user or default organization for ${event.params.userId}:`, error);
      const userId = event.params.userId;
      // Set status to 'failed' to prevent retries and to indicate a problem.
      try {
        await db.collection("Users").doc(userId).update({
          status: "failed",
          error: error instanceof Error ? error.message : "Unknown error",
        });
      } catch (updateError) {
        logger.error(`Failed to update user ${userId} status to failed:`, updateError);
      }
    }
  },
);
