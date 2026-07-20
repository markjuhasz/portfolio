import { config as loadEnv } from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

const __dir = path.dirname(fileURLToPath(import.meta.url));
loadEnv({
  path: path.resolve(__dir, "../../../.env"),
  override: false
});
