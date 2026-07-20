import type { PictogramVariant } from "@/components/animated/pictogram-paths";

/** Claude marketing placeholders — Lotties served locally, SVG fallbacks from Sanity CDN. */
export type ClaudeIllustration = {
  name: string;
  /** Same-origin Lottie JSON (downloaded from Anthropic Sanity CDN). */
  lottiePath: string;
  fallbackUrl: string;
};

const SANITY_IMG = (path: string) =>
  `https://cdn.sanity.io/images/4zrzovbb/claude-com/${path}`;

const LOTTIE = (file: string) => `/lottie/${file}.json`;

export const CLAUDE_LOTTIES: Record<PictogramVariant, ClaudeIllustration> = {
  intro: {
    name: "Object Question",
    lottiePath: LOTTIE("intro"),
    fallbackUrl: SANITY_IMG(
      "bc2cdd098659a53ab5d9de3dbaa97d4d378585e6-500x500.svg",
    ),
  },
  "tier-1": {
    name: "Node Sprout",
    lottiePath: LOTTIE("tier-1"),
    fallbackUrl: SANITY_IMG(
      "0a91f2b80774e1ae4f62e30463c5633efffcb297-500x500.svg",
    ),
  },
  "tier-2": {
    name: "Node Tree",
    lottiePath: LOTTIE("tier-2"),
    fallbackUrl: SANITY_IMG(
      "96f5d8c51bf134697078cd5985c9da3de4f361c3-500x500.svg",
    ),
  },
  "tier-3": {
    name: "Object Building",
    lottiePath: LOTTIE("tier-3"),
    fallbackUrl: SANITY_IMG(
      "75800e89c7b58334a2dbbf19df489ec25f4463f5-500x500.svg",
    ),
  },
  timeline: {
    name: "Object Toolbox",
    lottiePath: LOTTIE("timeline"),
    fallbackUrl: SANITY_IMG(
      "ef6ea7982c520b0f9a4ea577a903bc6961996124-500x500.svg",
    ),
  },
  terminal: {
    name: "Hand Link",
    lottiePath: LOTTIE("terminal"),
    fallbackUrl: SANITY_IMG(
      "9493a1f3bd1d0dfd9d631e45f49470228efeeb87-500x500.svg",
    ),
  },
  "project-a": {
    name: "Object Mailbox",
    lottiePath: LOTTIE("mailbox"),
    fallbackUrl: SANITY_IMG(
      "2b16cbec38da163034ebb9c5149183d2fca1e3f0-500x500.svg",
    ),
  },
  "project-b": {
    name: "Node Sprout",
    lottiePath: LOTTIE("tier-1"),
    fallbackUrl: SANITY_IMG(
      "0a91f2b80774e1ae4f62e30463c5633efffcb297-500x500.svg",
    ),
  },
  "project-c": {
    name: "Hand Link",
    lottiePath: LOTTIE("terminal"),
    fallbackUrl: SANITY_IMG(
      "9493a1f3bd1d0dfd9d631e45f49470228efeeb87-500x500.svg",
    ),
  },
  "project-d": {
    name: "Object Toolbox",
    lottiePath: LOTTIE("timeline"),
    fallbackUrl: SANITY_IMG(
      "ef6ea7982c520b0f9a4ea577a903bc6961996124-500x500.svg",
    ),
  },
  "project-e": {
    name: "Object Question",
    lottiePath: LOTTIE("intro"),
    fallbackUrl: SANITY_IMG(
      "bc2cdd098659a53ab5d9de3dbaa97d4d378585e6-500x500.svg",
    ),
  },
  detail: {
    name: "Node Tree",
    lottiePath: LOTTIE("tier-2"),
    fallbackUrl: SANITY_IMG(
      "96f5d8c51bf134697078cd5985c9da3de4f361c3-500x500.svg",
    ),
  },
};

/** Same-origin copies of Claude marketing placeholders (see public/previews/). */
export const CLAUDE_TERMINAL_PREVIEW = "/previews/terminal.webp";
export const CLAUDE_IDE_PREVIEW = "/previews/ide.webp";
export const CLAUDE_WEB_PREVIEW = "/previews/web.webp";

export const CLAUDE_PROJECT_PREVIEWS = [
  CLAUDE_TERMINAL_PREVIEW,
  CLAUDE_IDE_PREVIEW,
  CLAUDE_WEB_PREVIEW,
  CLAUDE_TERMINAL_PREVIEW,
  CLAUDE_WEB_PREVIEW,
] as const;
