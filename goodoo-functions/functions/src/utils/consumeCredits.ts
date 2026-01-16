
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import * as logger from "firebase-functions/logger";
import { updateUserActivity } from "./activity";

interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
}

interface UsageContext {
  sourceId?: string;
  sourceType?: string;
  chatId?: string;
  messageId?: string;
  artifactId?: string;
  promptId?: string;
  recordingId?: string;
  chunkId?: string;
}

interface PricingTier {
  upTo: number;
  price: number;
}

interface AIModel {
  id: string;
  name: string;
  modelId: string;
  pricing: {
    input: PricingTier[];
    output: PricingTier[];
  };
  tokenLimits: {
    input: number;
    output: number;
  };
  updatedAt?: FirebaseFirestore.Timestamp;
}

interface ConsumeCreditsParams {
  projectId: string;
  organizationId: string; // Changed from ownerId to organizationId
  actorUserId: string;
  action: "CHAT_MESSAGE" | "ARTIFACT_GENERATION" | "SOURCE_ANALYSIS" | "RECORDING_ANALYSIS" | "PROJECT_ASSET_GENERATION";
  tokenUsage: TokenUsage;
  model: AIModel;
  context: UsageContext;
}

export async function consumeCredits(params: ConsumeCreditsParams): Promise<void> {
  const { projectId, organizationId, actorUserId, action, tokenUsage, model, context } = params;

  const totalTokens = tokenUsage.inputTokens + tokenUsage.outputTokens;

  if (totalTokens <= 0) {
    return;
  }

  const db = getFirestore();
  const organizationRef = db.collection("Organizations").doc(organizationId);
  const usageRef = db.collection("Usage").doc();

  try {
    await db.runTransaction(async (transaction) => {
      const organizationDoc = await transaction.get(organizationRef);
      if (!organizationDoc.exists) {
        throw new Error(`Organization ${organizationId} not found.`);
      }

      // Decrement the organization's credit balance
      transaction.update(organizationRef, {
        "subscription.credits": FieldValue.increment(-totalTokens),
      });

      // Create the detailed usage document with full model object
      // Convert Firestore Timestamps to plain objects for BigQuery compatibility
      const modelForStorage: Record<string, any> = {
        id: model.id,
        name: model.name,
        modelId: model.modelId,
        pricing: model.pricing,
        tokenLimits: model.tokenLimits,
      };

      // Only include updatedAt if it exists and has toDate method (is a Firestore Timestamp)
      if (model.updatedAt && typeof model.updatedAt.toDate === 'function') {
        modelForStorage.updatedAt = model.updatedAt.toDate().toISOString();
      }

      transaction.set(usageRef, {
        billedOrganizationId: organizationId, // New field for organization billing
        billedUserId: null, // Deprecated but kept for backward compatibility
        actorUserId,
        projectId,
        action,
        model: modelForStorage,
        context,
        cost: {
          inputTokens: tokenUsage.inputTokens,
          outputTokens: tokenUsage.outputTokens,
          totalTokens: totalTokens,
        },
        timestamp: FieldValue.serverTimestamp(),
      });
    });

    logger.info(`Consumed ${totalTokens} credits for organization ${organizationId} for action ${action}.`);

    // Track user activity (fire and forget)
    updateUserActivity(actorUserId).catch(err => 
      logger.error(`Error tracking activity for user ${actorUserId}:`, err)
    );

  } catch (error) {
    logger.error("Error consuming credits:", error);
    // Don't rethrow, as the primary action (AI generation) has already completed.
    // The failed credit consumption will be logged.
  }
}
