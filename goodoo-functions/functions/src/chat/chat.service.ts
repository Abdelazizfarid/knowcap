/**
 * Core service for handling new chat messages.
 */
import * as logger from "firebase-functions/logger";
import { getFirestore } from "firebase-admin/firestore";
import { v4 as uuidv4 } from "uuid";
import { hasSufficientCredits } from "../utils/limitation";
import { consumeCredits } from "../utils/consumeCredits";
import { generateChatTitle } from "./title.service";
import { processContext } from "./context.service";
import { constructPrompt } from "./prompt.service";
import { generateAIResponse } from "./ai.service";
import { saveArtifacts, updateArtifacts } from "./artifact.service";
import { sendErrorToChat } from "./chat.utils";
import { ArtifactSchema, ArtifactUpdateSchema } from "./chat.types";
import { z } from "zod";

/**
 * Handles the entire process of responding to a new chat message.
 * @param projectId The ID of the project.
 * @param chatId The ID of the chat.
 * @param message The message document snapshot.
 */
export async function handleNewMessage(
  projectId: string,
  chatId: string,
  message: FirebaseFirestore.DocumentSnapshot,
) {
  const messageId = message.id;
  const trace = `[${chatId}/${messageId}]`;
  const messageData = message.data();

  if (!messageData) {
    logger.info(`${trace} Message has no data, skipping.`);
    return;
  }

  const db = getFirestore();

  try {
    // 0. Check for sufficient credits
    logger.info(`${trace} Checking credits.`);
    const projectDoc = await db.collection("Projects").doc(projectId).get();
    const organizationId = projectDoc.data()?.organizationId;

    if (!organizationId) {
      await sendErrorToChat(db, projectId, chatId, message.ref, "project_organization_not_found", "Cannot process message: The project's organization could not be determined.");
      logger.error(`${trace} Project ${projectId} has no organization. Could not process message.`);
      return;
    }

    if (!(await hasSufficientCredits(organizationId))) {
      await sendErrorToChat(db, projectId, chatId, message.ref, "insufficient_credits", "Your organization has insufficient credits to send a message. Please upgrade your plan or purchase more credits.");
      logger.warn(`${trace} Organization ${organizationId} has insufficient credits for chat message in project ${projectId}.`);
      return;
    }
    logger.info(`${trace} Credit check passed.`);

    // 1. Fetch chat history
    logger.info(`${trace} Fetching chat history.`);
    const messagesSnapshot = await db.collection("Projects").doc(projectId).collection("Chats").doc(chatId).collection("Messages").orderBy("metadata.createdAt", "asc").get();
    const chatHistory = messagesSnapshot.docs.map((doc) => doc.data());
    logger.info(`${trace} Fetched ${chatHistory.length} messages from history.`);

    // If this is the first message, generate a title
    if (messagesSnapshot.docs.length === 1 && messageData.parts) {
      const messageContent = messageData.parts.map((p: any) => p.content).join(" ");
      await generateChatTitle(projectId, chatId, messageContent);
    }

    // 2. Fetch and process context
    const { contextContent, mediaParts, publicUrlDetailsMap } = await processContext(db, projectId, messageData);

    // 3. Construct the prompt
    logger.info(`${trace} Constructing prompt.`);
    const { finalPrompt, model, temperature } = await constructPrompt(db, projectId, chatId, messageData, chatHistory, contextContent, mediaParts);

    // 4. Call the AI model
    logger.info(`${trace} Final context being passed to AI:`, { finalPrompt });
    logger.info(`${trace} Calling AI model.`);
    const result = await generateAIResponse(finalPrompt, model.modelId, temperature);
    logger.info(`${trace} AI model call completed.`);

    const aiResponse = result.output;

    if (!aiResponse || !aiResponse.parts || aiResponse.parts.length === 0) {
      await sendErrorToChat(db, projectId, chatId, message.ref, "ai_generation_failed", "The AI failed to generate a response. This could be a temporary issue. Please try again shortly.");
      logger.error(`${trace} AI generation failed. Response was empty.`);
      return;
    }

    // Consume credits
    logger.info(`${trace} Consuming credits.`);
    await consumeCredits({
      projectId,
      organizationId,
      actorUserId: messageData.senderId,
      action: "CHAT_MESSAGE",
      model: model,
      tokenUsage: { inputTokens: result.usage?.inputTokens ?? 0, outputTokens: result.usage?.outputTokens ?? 0 },
      context: { chatId: chatId, messageId: messageId },
    });
    logger.info(`${trace} Credits consumed.`);

    const partsWithIds = aiResponse.parts.map((part) => ({ ...part, id: uuidv4() }));

    // 5. Save the AI's response
    logger.info(`${trace} Saving AI response.`);
    const aiMessageRef = await db.collection("Projects").doc(projectId).collection("Chats").doc(chatId).collection("Messages").add({
      sender: "AI",
      senderId: null,
      parts: partsWithIds,
      context: [],
      metadata: { createdAt: new Date() },
    });

    // 6. Auto-save artifacts and handle updates
    const artifactParts = partsWithIds.filter((p) => p.type === "artifact") as (z.infer<typeof ArtifactSchema> & { id: string })[];
    const artifactUpdateParts = partsWithIds.filter((p) => p.type === "artifact_update") as (z.infer<typeof ArtifactUpdateSchema> & { id: string })[];

    if (artifactUpdateParts.length > 0) {
      await updateArtifacts(db, projectId, artifactUpdateParts, messageData, aiMessageRef);
    }

    if (artifactParts.length > 0) {
      let visibilityScope = "member";
      try {
        const memberDoc = await db.collection("Projects").doc(projectId).collection("Members").doc(messageData.senderId).get();
        const role = memberDoc.data()?.role;
        if (role === "chatonly") {
          visibilityScope = "chat_only";
        }
      } catch (e) {
        logger.warn(`${trace} Failed to fetch member role for visibility scope, defaulting to 'member'.`, e);
      }

      await saveArtifacts(db, projectId, chatId, aiMessageRef, artifactParts, messageData, publicUrlDetailsMap, visibilityScope);
    }

    // 7. Update the original message state
    await message.ref.update({ state: "processed" });

    logger.info(`${trace} AI response sent and message marked as processed.`);
  } catch (error) {
    logger.error(`${trace} Error processing message:`, error);
    await sendErrorToChat(db, projectId, chatId, message.ref, "internal_error", "A system error occurred while processing your message. Our team has been notified. Please try again later.");
  }
}
