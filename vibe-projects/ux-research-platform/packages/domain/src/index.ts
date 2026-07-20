export type ProjectStatus = "active" | "paused" | "archived";

export type Role = "researcher" | "designer" | "pm" | "viewer";

export * from "./research-ai/source-payload";
export * from "./research-ai/chat-segments";
export * from "./research-ai/global-segment-citations";
export * from "./research-ai/tool-contracts";
export * from "./research-ai/prompt-contracts";
