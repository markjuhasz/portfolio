export const featureFlags = {
  /** Runtime: set `OPENVIKING_ENABLED=true` (worker + web). See `docs/openviking.md`. */
  openvikingEnabled: false,
  feedbackConnectorsEnabled: false,
  analyticsSignalsEnabled: false,
  repositoryChatEnabled: false,
  journeyModelEnabled: false,
  journeyBuilderUiEnabled: false,
  calendarSyncEnabled: false,
  advancedRoadmapScoringEnabled: false,
  stakeholderBriefsEnabled: false
} as const;

