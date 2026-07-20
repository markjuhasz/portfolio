import Groq from 'groq-sdk';

let _client: Groq | null = null;

/** Lazy client — avoids throwing at import when GROQ_API_KEY is unset (optional feature). */
export function getGroqClient(): Groq {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('GROQ_API_KEY is not set');
  }
  if (!_client) {
    _client = new Groq({ apiKey });
  }
  return _client;
}
