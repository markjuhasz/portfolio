import { openVikingPrimaryBaseUrl } from "@ux-platform/ai";

export function getOpenVikingBaseUrlForWorkerJob(): string {
  return openVikingPrimaryBaseUrl();
}
