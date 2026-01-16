
import { onSchedule } from "firebase-functions/v2/scheduler";
import * as logger from "firebase-functions/logger";
import * as admin from "firebase-admin";
import { FieldValue, Timestamp } from "firebase-admin/firestore";

const BATCH_SIZE = 500;

// This function runs daily at midnight UTC.
export const refillFreeCredits = onSchedule(
  { schedule: "0 0 * * *", memory: "1GiB" },
  async (event) => {
  logger.info("Starting daily credit refill process for free organizations...");

  const db = admin.firestore();

  try {
    // 1. Get the default free plan details
    const settingsDoc = await db.collection("Global").doc("billing-settings").get();
    const defaultPlanId = settingsDoc.data()?.defaultPlanId;

    if (!defaultPlanId) {
      logger.error("No default plan is set in /Global/billing-settings. Cannot refill credits.");
      return;
    }

    const planDoc = await db.collection("Plans").doc(defaultPlanId).get();
    if (!planDoc.exists) {
      logger.error(`Default plan document ${defaultPlanId} not found. Cannot refill credits.`);
      return;
    }
    const freePlanCredits = planDoc.data()?.credits || 0;

    // 2. Query for organizations who are on the free plan and are due for a refill
    const now = Timestamp.now();
    const query = db.collection("Organizations")
      .where("subscription.planId", "==", defaultPlanId)
      .where("subscription.nextCreditRefill", "<=", now)
      .limit(BATCH_SIZE);

    const snapshot = await query.get();

    if (snapshot.empty) {
      logger.info("No free organizations are due for a credit refill today.");
      return;
    }

    logger.info(`Found ${snapshot.size} organizations to process for credit refill.`);

    // 3. Process the batch
    const writeBatch = db.batch();
    const nextRefillDate = new Date();
    nextRefillDate.setDate(nextRefillDate.getDate() + 30);
    const nextRefillTimestamp = Timestamp.fromDate(nextRefillDate);

    snapshot.docs.forEach(doc => {
      logger.info(`  - Refilling credits for organization ${doc.id}`);
      writeBatch.update(doc.ref, {
        "subscription.credits": freePlanCredits,
        "subscription.maxCredits": freePlanCredits,
        "subscription.nextCreditRefill": nextRefillTimestamp,
        "metadata.updatedAt": FieldValue.serverTimestamp(),
      });
    });

    await writeBatch.commit();

    logger.info(`Successfully refilled credits for ${snapshot.size} organizations.`);

    // If the batch was full, there might be more organizations to process.
    // The function will run again tomorrow to catch them. This is a simple and safe way
    // to handle pagination over time without complex recursive function calls.
    if (snapshot.size === BATCH_SIZE) {
      logger.warn("Processed a full batch. More organizations may be pending for the next run.");
    }

  } catch (error) {
    logger.error("An error occurred during the credit refill process:", error);
  }
});
