/**
 * Shim for bundlers (e.g. Next.js Turbopack) that resolve `./embeddings-openai.js`
 * literally. Implementation lives in `embeddings-openai.ts`; `tsc` emits real `.js`
 * into `dist/` for Node (worker). This file is excluded from `tsc` via tsconfig.
 */
export { embedTextsOpenAICompatible } from "./embeddings-openai.ts";
