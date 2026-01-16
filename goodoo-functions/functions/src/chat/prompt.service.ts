/**
 * Service for constructing the prompt to be sent to the AI.
 */

import { getPrompt } from "../prompts/promptManager";

/**
 * Constructs the prompt for the AI model.
 * @param db The Firestore instance.
 * @param projectId The ID of the project.
 * @param chatId The ID of the chat.
 * @param messageData The data of the current message.
 * @param chatHistory The chat history.
 * @param contextContent The processed context content.
 * @returns The final prompt parts.
 */
export async function constructPrompt(
  db: FirebaseFirestore.Firestore,
  projectId: string,
  chatId: string,
  messageData: FirebaseFirestore.DocumentData,
  chatHistory: FirebaseFirestore.DocumentData[],
  contextContent: string,
  mediaParts: any[],
) {
  const messageContent = messageData.parts
    ? messageData.parts.map((p: any) => p.content).join(" ")
    : "";

  const historyString = chatHistory
    .map(
      (msg: any) =>
        `${msg.sender}: ${msg.parts.map((p: any) => p.content).join(" ")}`,
    )
    .join("\n");

  // Fetch existing tags to pass to the AI
  const tagsSnapshot = await db
    .collection("Projects")
    .doc(projectId)
    .collection("Tags")
    .get();
  const existingTags = tagsSnapshot.docs.map((doc) => doc.id).join(", ");

  // Fetch all artifacts generated in this chat for context
  const allArtifactParts = chatHistory
    .filter((msg: any) => msg.sender === "AI")
    .flatMap((msg: any) => msg.parts)
    .filter((part: any) => part.type === "artifact");

  const savedArtifactIds = allArtifactParts
    .map((p: any) => p.id)
    .filter(Boolean);

  let savedArtifactsContext = "";
  if (savedArtifactIds.length > 0) {
    const uniqueArtifactIds = [...new Set(savedArtifactIds)];
    const artifactPromises = uniqueArtifactIds.map(async (artifactId) => {
      const versionsRef = db
        .collection("Projects")
        .doc(projectId)
        .collection("Artifacts")
        .doc(artifactId)
        .collection("Versions");
      const latestVersionSnapshot = await versionsRef
        .orderBy("version", "desc")
        .limit(1)
        .get();

      let latestVersionData;
      if (!latestVersionSnapshot.empty) {
        latestVersionData = latestVersionSnapshot.docs[0].data();
      } else {
        const artifactDoc = await db
          .collection("Projects")
          .doc(projectId)
          .collection("Artifacts")
          .doc(artifactId)
          .get();
        if (artifactDoc.exists) {
          latestVersionData = artifactDoc.data();
        }
      }

      if (latestVersionData) {
        return `--- Artifact Start ---\nID: ${artifactId}\nVersion: ${ 
          latestVersionData.version || 1 
        }\nName: ${ 
          latestVersionData.name || latestVersionData.title 
        }\nDescription: ${latestVersionData.description}\nContent:\n${latestVersionData.content}\n--- Artifact End ---\n`;
      }
      return null;
    });

    const resolvedArtifacts = await Promise.all(artifactPromises);
    savedArtifactsContext = resolvedArtifacts.filter(Boolean).join("\n");
  }

  const unsavedArtifactParts = allArtifactParts.filter((p: any) => !p.id);
  const unsavedArtifactsContext = unsavedArtifactParts.map(
    (artifactPart: any) => {
      const note =
        "Note: This artifact does not have an ID because it was not saved. It cannot be updated. To modify it, you must ask for a new artifact to be created with the desired changes.";
      return `--- Artifact Start ---\nID: None (Not Saved)\nName: ${ 
        artifactPart.title || artifactPart.name || "Untitled Artifact" 
      }\nDescription: ${artifactPart.description || ""}\nContent:\n${ 
        artifactPart.content || ""
      }\n${note}\n--- Artifact End ---\n`;
    },
  ).join("\n");

  const artifactsContext = [savedArtifactsContext, unsavedArtifactsContext]
    .filter(Boolean).join("\n\n");

  const { prompt: textPrompt, model, temperature } = await getPrompt("ai-chat-response", {
    projectId,
    contextContent,
    chatHistory: historyString,
    message: messageContent,
    existing_tags: existingTags,
    existing_artifacts: artifactsContext,
  });

  const finalPrompt = [...mediaParts, { text: textPrompt }];

  return { finalPrompt, model, temperature };
}
