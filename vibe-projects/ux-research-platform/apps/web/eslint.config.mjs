import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const nextConfig = require("eslint-config-next");

/** @type {import("eslint").Linter.Config[]} */
const config = [
  ...nextConfig,
  {
    rules: {
      // Next 16 / react-hooks 7: too strict for common patterns (dialog reset, hydration guard, layout sync).
      "react-hooks/set-state-in-effect": "warn",
      "import/no-anonymous-default-export": "off"
    }
  }
];

export default config;
