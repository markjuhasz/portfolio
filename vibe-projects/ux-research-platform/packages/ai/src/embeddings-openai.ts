/**
 * OpenAI-compatible `POST /v1/embeddings` (Ollama default; other OpenAI-compatible servers).
 */
export type OpenAIEmbeddingsOptions = {
  /** e.g. `http://127.0.0.1:11434/v1` (Ollama OpenAI-compatible base) */
  baseUrl: string;
  apiKey: string;
  model: string;
  batchSize?: number;
  /** Abort embedding HTTP calls after this many ms (local servers can hang). */
  timeoutMs?: number;
};

export async function embedTextsOpenAICompatible(
  texts: string[],
  options: OpenAIEmbeddingsOptions
): Promise<number[][]> {
  if (texts.length === 0) return [];

  const base = options.baseUrl.replace(/\/$/, "");
  const url = `${base}/embeddings`;
  const batchSize = options.batchSize ?? 32;
  const timeoutMs = options.timeoutMs ?? 120_000;
  const out: number[][] = [];

  for (let i = 0; i < texts.length; i += batchSize) {
    const batch = texts.slice(i, i + batchSize);
    const controller = new AbortController();
    const tid = setTimeout(() => controller.abort(), timeoutMs);
    let res: Response;
    try {
      res = await fetch(url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${options.apiKey}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          model: options.model,
          input: batch
        }),
        signal: controller.signal
      });
    } finally {
      clearTimeout(tid);
    }

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Embeddings failed (${res.status}): ${errText}`);
    }

    const json = (await res.json()) as {
      data?: { embedding: number[]; index: number }[];
    };
    const data = Array.isArray(json.data) ? [...json.data] : [];
    data.sort((a, b) => a.index - b.index);
    for (const row of data) {
      if (Array.isArray(row.embedding)) {
        out.push(row.embedding);
      }
    }
  }

  return out;
}
