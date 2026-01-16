import { getFirestore } from "firebase-admin/firestore";
import * as logger from "firebase-functions/logger";
import { HttpsError } from "firebase-functions/v2/https";

/**
 * Checks if an organization has enough credits to perform an action.
 *
 * @param organizationId The ID of the organization.
 * @param creditsToConsume The number of credits required for the action. Defaults to 1 to check for any positive balance.
 * @returns A boolean indicating if the organization has sufficient credits.
 */
export async function hasSufficientCredits(
  organizationId: string,
  creditsToConsume = 1,
): Promise<boolean> {
  if (creditsToConsume <= 0) {
    return true;
  }

  console.log("ORG ID >> ", organizationId);

  const db = getFirestore();
  const organizationRef = db.collection("Organizations").doc(organizationId);
  const organizationDoc = await organizationRef.get();

  if (!organizationDoc.exists) {
    throw new HttpsError(
      "not-found",
      `Organization ${organizationId} not found.`,
    );
  }

  const currentCredits = organizationDoc.data()?.subscription?.credits || 0;

  if (currentCredits < creditsToConsume) {
    logger.warn(
      `Organization ${organizationId} has insufficient credits. Required: ${creditsToConsume}, Available: ${currentCredits}.`,
    );
    return false;
  }

  logger.info(
    `Organization ${organizationId} has ${currentCredits} credits. Action requires ${creditsToConsume}.`,
  );
  return true;
}
