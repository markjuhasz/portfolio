/**
 * Native Ollama `POST /api/embed` — avoids OpenAI-shim ambiguity for local-first RAG.
 * Docs: https://docs.ollama.com/api/embed
 */
export type OllamaNativeEmbedOptions = {
  /** e.g. `http://127.0.0.1:11434` */
  ollamaRootUrl: string;
  model: string;
  batchSize?: number;
  timeoutMs?: number;
};

export async function embedTextsOllamaNative(
  texts: string[],
  options: OllamaNativeEmbedOptions
): Promise<number[][]> {
  if (texts.length === 0) return [];

  const root = options.ollamaRootUrl.replace(/\/$/, "");
  const url = `${root}/api/embed`;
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
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: options.model,
          input: batch.length === 1 ? batch[0] : batch
        }),
        signal: controller.signal
      });
    } finally {
      clearTimeout(tid);
    }

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Ollama native embeddings failed (${res.status}): ${errText}`);
    }

    const json = (await res.json()) as {
      embeddings?: number[][];
    };
    const emb = json.embeddings;
    if (!Array.isArray(emb)) {
      throw new Error("Ollama native embeddings: missing embeddings array");
    }
    for (const row of emb) {
      if (Array.isArray(row)) out.push(row);
    }
  }

  return out;
}
