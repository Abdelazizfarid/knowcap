/**
 * Contains all the Zod schemas and type definitions related to the chat functionality.
 */
import { z } from "genkit";

// Define the data structures based on doc.md
// Using enum instead of literal for Gemini API compatibility
export const ArtifactSchema = z.object({
  type: z.enum(["artifact"]),
  title: z.string().describe("A short, descriptive title for the artifact."),
  description: z.string().describe(
    "A short summary of what the artifact is about.",
  ),
  content: z.string().describe("HTML content for the artifact"),
  tags: z.array(z.string())
    .optional()
    .describe(
      "A list of relevant tags for this artifact. Use existing tags if possible.",
    ),
});

export const TextSchema = z.object({
  type: z.enum(["text"]),
  content: z.string(),
});

export const MarkdownSchema = z.object({
  type: z.enum(["markdown"]),
  content: z.string().describe("Well-formatted Markdown content."),
});

export const ArtifactUpdateSchema = z.object({
  type: z.enum(["artifact_update"]),
  artifactIdToUpdate: z.string().describe("The ID of the artifact to update."),
  newContent: z.string().describe(
    "The new, updated HTML content for the artifact.",
  ),
});

export const PartSchema = z.union([
  TextSchema,
  MarkdownSchema,
  ArtifactSchema,
  ArtifactUpdateSchema,
]);

export const AIResponseSchema = z.object({
  parts: z.array(PartSchema).describe("The structured response from the AI."),
});

export const TitleResponseSchema = z.object({
  title: z.string().describe("A short, concise title for the chat."),
});
