import OpenAI from "openai";
import { getChatCompletionEnv } from "@ai/chat-completion-env";
import { completeStructuredJson } from "@ai/structured-llm-completion";
import {
  speakerRoleMapJsonSchema,
  speakerRoleMapOutputSchema
} from "@ai/model-output-schemas";

export type TranscriptSpeakerInferArgs = {
  transcriptExcerpt: string;
  shorthandLabels: string[];
  participantCountHint?: number | null;
};

function normalizeRoleMap(
  labels: string[],
  raw: Record<string, string>
): Record<string, string> {
  const lowerToCanon = new Map(labels.map((l) => [l.toLowerCase(), l]));
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v !== "string") continue;
    const display = v.trim();
    if (!display) continue;
    const canon = lowerToCanon.get(k.trim().toLowerCase());
    if (canon) {
      out[canon] = display;
    }
  }
  return out;
}

/**
 * Maps transcript speaker tokens to short role labels (e.g. Interviewer, Participant).
 * Used when the researcher runs optional label refinement from the interview transcript page.
 */
export async function inferSpeakerRoleMap(
  args: TranscriptSpeakerInferArgs
): Promise<Record<string, string> | null> {
  const llmEnv = getChatCompletionEnv();
  if (!llmEnv || args.shorthandLabels.length < 2) {
    return null;
  }

  const modelId =
    process.env.TRANSCRIPT_SPEAKER_MODEL?.trim() || "qwen3.5:2b";

  const hintLine =
    args.participantCountHint != null && args.participantCountHint >= 1
      ? `The researcher indicated there are about ${args.participantCountHint} distinct speakers/participants (hint; transcript may differ slightly).`
      : "Speaker count is not specified.";

  const system = `You resolve speaker labels in a UX research interview transcript.
Return ONLY a JSON object: keys MUST be the speaker tokens exactly as given (same spelling/case), values MUST be short human-readable roles in English (e.g. "Interviewer", "Participant", "Moderator").
If a token is already a clear name or role, you may use it unchanged as the value.
Do not add keys that were not listed. No markdown, no explanation.`;

  const user = `${hintLine}

Speaker tokens (object keys you must use): ${JSON.stringify(args.shorthandLabels)}

Transcript excerpt:
${args.transcriptExcerpt.slice(0, 6000)}`;

  try {
    const client = new OpenAI({
      apiKey: llmEnv.apiKey,
      baseURL: llmEnv.baseUrl
    });
    const schema = speakerRoleMapOutputSchema(args.shorthandLabels);
    const jsonSchema = speakerRoleMapJsonSchema(args.shorthandLabels);

    const res = await completeStructuredJson(client, {
      baseUrl: llmEnv.baseUrl,
      apiKey: llmEnv.apiKey,
      model: modelId,
      system,
      user,
      maxTokens: 400,
      temperature: 0.1,
      jobType: "transcript_speaker_infer",
      step: "role_map",
      schema,
      jsonSchema,
      schemaName: "SpeakerRoleMapOutput",
      taskLabel: "transcript_speaker_infer"
    });

    if (!res.ok) {
      return null;
    }
    const map = normalizeRoleMap(args.shorthandLabels, res.data);
    return Object.keys(map).length > 0 ? map : null;
  } catch {
    return null;
  }
}
