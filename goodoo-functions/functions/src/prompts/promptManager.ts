/**
 * Manages fetching and rendering prompts from Firestore.
 */
import * as logger from "firebase-functions/logger";
import { getFirestoreInstance } from "../utils/firebaseAdmin";
import mustache from "mustache";

// Disable HTML escaping in mustache
mustache.escape = (text) => text;

export interface PricingTier {
  upTo: number; // Token threshold (0 means "infinity" or "and up")
  price: number; // Price per 1 million tokens
}

export interface AIModel {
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
  createdAt?: FirebaseFirestore.Timestamp;
  updatedAt?: FirebaseFirestore.Timestamp;
}

export interface PromptVersion {
  id: string;
  name: string;
  prompt: string;
  model: string; // This is the modelId reference
  temperature: number;
  maxOutputTokens?: number;
  topK?: number;
  topP?: number;
  createdAt: FirebaseFirestore.Timestamp;
  updatedAt: FirebaseFirestore.Timestamp;
}

export interface PromptResult {
  prompt: string;
  model: AIModel; // Changed from string to AIModel object
  temperature: number;
  maxOutputTokens: number;
  topK: number;
  topP: number;
}

/**
 * Fetches a prompt from Firestore, renders it with the given variables,
 * and returns the final prompt along with its configuration.
 *
 * @param promptName The name of the prompt to fetch (e.g., "ai-chat-response").
 * @param variables An object containing key-value pairs for template replacement.
 * @returns A promise that resolves to a PromptResult object.
 */
export async function getPrompt(
  promptName: string,
  variables: Record<string, any> = {},
): Promise<PromptResult> {
  const db = getFirestoreInstance();
  try {
    // 1. Fetch the main prompt document to get the active version ID
    const promptDocRef = db.collection("Prompts").doc(promptName);
    const promptDoc = await promptDocRef.get();

    if (!promptDoc.exists) {
      throw new Error(`Prompt document "${promptName}" not found.`);
    }

    const activeVersionId = promptDoc.data()?.activeVersion;
    if (!activeVersionId) {
      throw new Error(
        `Prompt "${promptName}" does not have an active version set.`,
      );
    }

    // 2. Fetch the active version of the prompt
    const versionDocRef = promptDocRef
      .collection("versions")
      .doc(activeVersionId);
    const versionDoc = await versionDocRef.get();

    if (!versionDoc.exists) {
      throw new Error(
        `Active prompt version "${activeVersionId}" not found for prompt "${promptName}".`,
      );
    }

    const promptVersion = versionDoc.data() as PromptVersion;

    // 3. Fetch the AI model document
    const modelId = promptVersion.model || "gemini-2.5-flash"; // Default model
    const modelDocRef = db.collection("Models").doc(modelId);
    const modelDoc = await modelDocRef.get();

    if (!modelDoc.exists) {
      throw new Error(
        `Model "${modelId}" not found in Models collection.`,
      );
    }

    const modelData = modelDoc.data() as AIModel;
    const fullModel: AIModel = {
      id: modelDoc.id,
      name: modelData.name,
      modelId: modelData.modelId,
      pricing: modelData.pricing,
      tokenLimits: modelData.tokenLimits,
      createdAt: modelData.createdAt,
      updatedAt: modelData.updatedAt,
    };

    // 4. Render the prompt using mustache
    const renderedPrompt = mustache.render(
      promptVersion.prompt,
      variables,
    );

    // 5. Return the result
    return {
      prompt: renderedPrompt,
      model: fullModel,
      temperature: promptVersion.temperature ?? 0.7, // Default temperature
      maxOutputTokens: promptVersion.maxOutputTokens ?? 8192, // Default max output tokens
      topK: promptVersion.topK ?? 40, // Default top K
      topP: promptVersion.topP ?? 0.95, // Default top P
    };
  } catch (error) {
    logger.error(
      `Failed to get and render prompt "${promptName}":`,
      error,
    );
    // Re-throw the error to be handled by the calling function
    throw error;
  }
}
