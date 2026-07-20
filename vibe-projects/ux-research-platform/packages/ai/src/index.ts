export interface AIService {
  summarizeInterview(input: {
    transcript: string;
    projectId: string;
    interviewId: string;
  }): Promise<{ summary: string }>;

  extractThemes(input: {
    transcript: string;
    projectId: string;
    interviewId: string;
  }): Promise<
    {
      name: string;
      summary: string;
      confidence: number;
    }[]
  >;
}

export interface EmbeddingService {
  embedText(input: { id: string; text: string }[]): Promise<number[][]>;
}

export { embedTextsOpenAICompatible } from "./embeddings-openai.js";
export type { OpenAIEmbeddingsOptions } from "./embeddings-openai.js";

export {
  embedTextsForRag,
  getEmbeddingProviderFromEnv,
  getEmbeddingTransportFromEnv,
  isRagEmbeddingConfigured,
  normalizeEmbeddingForRag
} from "./embeddings-rag.js";
export type { EmbeddingProviderName } from "./embeddings-rag.js";

export {
  augmentOpenAiCascadeForModelId,
  createChatCompletionClient,
  createChatCascade
} from "./openai-llm-env.js";
export {
  getChatCompletionCascade,
  getChatCompletionEnv,
  getGroqChatEnvIfConfigured,
  getLlmChatProvider,
  getLocalLmChatEnv,
  isChatCompletionConfigured,
  isLlmChatGroqMode
} from "./chat-completion-env.js";
export type {
  ChatCompletionEnv,
  ChatCompletionEnvSource,
  ChatCascadeTarget,
  LlmChatProviderMode
} from "./chat-completion-env.js";

export {
  isGeminiGenerativeLanguageModelId,
  normalizeGeminiModelIdForApi
} from "./gemini-chat-model.js";

export {
  resolveProjectChatLlm,
  type ProjectChatLlmResolution
} from "./project-chat-llm-routing.js";

export {
  resolvePrimaryLlmModelId,
  resolveSmallLlmModelId,
  resolveInterviewReduceModelId,
  resolveInterviewChunkModelId,
  resolveLlmFallbackModelId,
  resolveGoogleGenerativeLanguageApiKey,
  DEFAULT_LLM_FALLBACK_MODEL_ID
} from "./llm-env.js";

export {
  interviewLlmTimeoutMs,
  llmcodeLlmTimeoutMs,
  workerLlmTimeoutMs
} from "./llm-timeouts.js";

export {
  budgetForTask,
  type LlmJobBudget
} from "./llm-job-budgets.js";
export {
  cascadeLlmOnFailureEnabled,
  resolveLlmModelForTask,
  type LlmTaskKind
} from "./llm-task-routing.js";
export {
  completeOpenAiCompatibleChat,
  completeOpenAiCompatibleChatWithCascade,
  type LocalLlmChatParams,
  type LocalLlmChatResult
} from "./local-chat-completion.js";

export {
  classifyModelProvider,
  resolveLlmModelForTarget,
  resolveLlmModelForTransport,
  type ClassifiedModelProvider,
  type ResolveLlmModelForTargetOpts
} from "./llm-openai-cascade-utils.js";

export type { LlmOutputContract, JsonSchemaObject } from "./llm-output-contract.js";
export { contractUsesStructuredDecoding } from "./llm-output-contract.js";

export {
  looksLikeOllamaOpenAiShim,
  shouldUseOllamaNativeStructured,
  openAiCompatibleBaseToOllamaApiRoot,
  useVllmStructuredOutputsExtraBody,
  isLikelyUnsupportedStructuredOutputError
} from "./llm-server-detection.js";

export { ollamaNativeChatCompletion } from "./ollama-native-chat.js";

export {
  completeStructuredJson,
  completeStructuredJsonWithCascade,
  type CompleteStructuredJsonParams,
  type StructuredJsonResult,
  type StructuredJsonOk,
  type StructuredJsonFail
} from "./structured-llm-completion.js";

export {
  interviewThemeRowSchema,
  interviewThemesOutputSchema,
  interviewHighlightsOutputSchema,
  interviewChunkNotesOutputSchema,
  speakerTurnRowSchema,
  speakerTurnsOutputSchema,
  clusterDraftThemeSchema,
  clusterThemesOutputSchema,
  llmcodeBatchResultRowSchema,
  llmcodeBatchOutputSchema,
  speakerRoleMapOutputSchema,
  interviewThemesJsonSchema,
  interviewHighlightsJsonSchema,
  interviewChunkNotesJsonSchema,
  speakerTurnsJsonSchema,
  clusterThemesJsonSchema,
  llmcodeBatchJsonSchema,
  speakerRoleMapJsonSchema,
  workflowExtractObservationsOutputSchema,
  workflowIaTreeOutputSchema,
  workflowJourneyStepSchema,
  workflowJourneyOutputSchema,
  workflowPersonaRowSchema,
  workflowPersonasOutputSchema,
  workflowRecommendationRowSchema,
  workflowRecommendationsOutputSchema,
  workflowRoadmapRowSchema,
  workflowRoadmapOutputSchema,
  workflowExtractObservationsJsonSchema,
  workflowIaTreeJsonSchema,
  workflowJourneyJsonSchema,
  workflowPersonasJsonSchema,
  workflowRecommendationsJsonSchema,
  workflowRoadmapJsonSchema,
  workflowStructuredSchemasForTask,
  observationKindEnum,
  observationConfidenceEnum,
  observationEvidenceStrengthEnum,
  workflowObservationOutputRowSchema,
  workflowEvidenceSuggestionRowSchema
} from "./model-output-schemas.js";

export type {
  InterviewThemesOutput,
  InterviewHighlightsOutput,
  InterviewChunkNotesOutput,
  SpeakerTurnsOutput,
  WorkflowExtractObservationsOutput,
  WorkflowJourneyOutput,
  WorkflowPersonasOutput,
  WorkflowRecommendationsOutput,
  WorkflowRoadmapOutput,
  WorkflowIaTreeOutput,
  WorkflowObservationOutputRow
} from "./model-output-schemas.js";

export {
  WORKFLOW_OBSERVATION_SYSTEM_CONTRACT,
  WORKFLOW_RECOMMENDATION_SYSTEM_CONTRACT
} from "./workflow-prompt-contracts.js";

export {
  composeRecommendationDescription,
  confidenceLevelToNumber,
  confidenceNumberToLevel,
  isNewObservationShape,
  isNewRecommendationShape,
  normalizeWorkflowObservationRow,
  sanitizeWorkflowObservationsPayload,
  sanitizeWorkflowRecommendationsPayload,
  validateWorkflowObservationRow,
  validateWorkflowObservationRowLegacy,
  validateWorkflowRecommendationRow
} from "./workflow-output-quality.js";

export type {
  ObservationValidationContext,
  RecommendationValidationContext
} from "./workflow-output-quality.js";

export {
  parseLlmcodeAssignmentsProtocol,
  buildLlmcodeLineProtocolInstructions,
  type LlmcodeProtocolRow,
  type LlmcodeLineProtocolAdherence
} from "./llmcode-protocol-parser.js";

export {
  stripJsonFences,
  parseJsonLoose,
  parseJsonLooseLogged
} from "./json-llm.js";

export {
  CURATED_DEFAULT_LLM_MODEL_ID,
  CURATED_SHARED_LLM_MODEL_IDS,
  DEFAULT_SHARED_LLM_MODEL_ID,
  getSharedLlmModels,
  isLegacyGeminiWorkflowModelId,
  LEGACY_GEMINI_WORKFLOW_MODEL_IDS,
  resolveSharedLlmModelId,
  SHARED_LLM_MODELS,
  WORKBENCH_TEMPLATE_DEFAULT_ENGINE_MODEL_ID
} from "./llm-model-registry.js";

export {
  clampMaxTokensToModelProfile,
  DEFAULT_WORKFLOW_PRESET_TASKS,
  getLlmOutputTokenProfile,
  maxAllowedMaxTokens,
  normalizeModelIdForProfile,
  recommendedMaxTokens,
  recommendedMaxTokensForWorkflowTask,
  recommendedMaxTokensForWorkflowTasks,
  workflowEngineMaxTokenPresetOptions,
  workbenchOutputNodeTypeToWorkflowTask,
  type LlmOutputTokenProfile
} from "./llm-model-profiles.js";

export {
  computeLlmModelCatalog,
  isModelAvailable,
  projectChatProviderHintFromCatalog,
  resolveModelIdWithReachability,
  type LlmBackendReachability,
  type LlmCatalogEntry,
  type LlmCatalogProviderKind,
  type LlmModelCatalogResponse,
  type ModelReachabilityContext,
  type ModelReachabilitySwap
} from "./llm-model-catalog.js";

export {
  discoverGoogleGenerativeModels,
  discoverLmServerModels,
  discoverOllamaTags,
  discoverOpenAiCompatibleModels,
  inferOllamaApiRootForTags,
  normalizeLmServerToOpenAiV1Base
} from "./llm-model-discovery.js";

export {
  isOpenVikingAllowedInCurrentMode,
  isOpenVikingSupplementalEnabled,
  openVikingFetch,
  openVikingHttpBaseUrl,
  openVikingMultipartRequestHeaders,
  openVikingPrimaryBaseUrl,
  openVikingRequestHeaders,
  resolveOpenVikingBaseUrl,
  type OpenVikingHttpOpts
} from "./openviking-endpoint.js";

export {
  isSafeLocalModeEnabled,
  isSafeLocalModeEnabledClient
} from "./safe-local-mode.js";

