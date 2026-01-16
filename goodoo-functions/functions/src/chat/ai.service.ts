/**
 * Service for interacting with the Genkit AI model.
 */
import { genkit } from "genkit";
import { googleAI } from "@genkit-ai/googleai";
import { defineSecret } from "firebase-functions/params";
import { AIResponseSchema } from "./chat.types";

const apiKey = defineSecret("GENKIT_API_KEY");

function getGenkitInstance() {
  return genkit({
    plugins: [
      googleAI({
        apiKey: apiKey.value(),
      }),
    ],
    model: googleAI.model("gemini-2.5-pro"),
  });
}

/**
 * Calls the AI model and returns a structured response.
 * @param prompt The prompt to send to the AI.
 * @param model The model to use.
 * @param temperature The temperature for the AI generation.
 * @returns The structured AI response.
 */
export async function generateAIResponse(
  prompt: any[],
  model: string,
  temperature: number,
) {
  const ai = getGenkitInstance();
  const result = await ai.generate({
    prompt,
    model: googleAI.model(model),
    config: { temperature },
    output: { schema: AIResponseSchema },
  });

  return result;
}
