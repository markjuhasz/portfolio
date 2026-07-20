import { z } from "zod";

const envSchema = z.object({
  ENABLE_CASE_STUDIES_AUTH: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
  CASE_STUDIES_PASSWORD: z.string().optional(),
  CASE_STUDIES_SECRET: z.string().min(32).optional(),
});

function parseEnv() {
  const parsed = envSchema.safeParse({
    ENABLE_CASE_STUDIES_AUTH: process.env.ENABLE_CASE_STUDIES_AUTH ?? "false",
    CASE_STUDIES_PASSWORD: process.env.CASE_STUDIES_PASSWORD,
    CASE_STUDIES_SECRET: process.env.CASE_STUDIES_SECRET,
  });

  if (!parsed.success) {
    throw new Error(`Invalid environment: ${parsed.error.message}`);
  }

  const data = parsed.data;

  if (data.ENABLE_CASE_STUDIES_AUTH) {
    if (!data.CASE_STUDIES_PASSWORD || !data.CASE_STUDIES_SECRET) {
      throw new Error(
        "CASE_STUDIES_PASSWORD and CASE_STUDIES_SECRET (32+ chars) are required when ENABLE_CASE_STUDIES_AUTH=true",
      );
    }
  }

  return data;
}

export const env = parseEnv();
