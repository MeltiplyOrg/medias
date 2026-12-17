import type { ParsedStage } from "./stages";

export const mediasWorkerCompatibility = {
  date: "2026-11-29",
  flags: ["nodejs_compat"] as "nodejs_compat"[],
};

export const mediasSmartPlacement = {
  mode: "smart" as const,
};

export const mediasWorkersCache = {
  enabled: true,
} as const;

export function mediasWorkerObservabilityFor(stage: ParsedStage) {
  return {
    enabled: true,
    issues: {
      enabled: true,
    },
    logs: {
      enabled: true,
      headSamplingRate: 1,
      invocationLogs: true,
      persist: true,
    },
    traces: {
      enabled: true,
      headSamplingRate: stage.kind === "production" ? 0.1 : 1,
      persist: true,
    },
  };
}

export const mediasWorkerObservability = {
  enabled: true,
  logs: {
    enabled: true,
    headSamplingRate: 1,
    invocationLogs: true,
    persist: true,
  },
  traces: {
    enabled: true,
    headSamplingRate: 0.1,
    persist: true,
  },
};

export function ephemeralWorkersDev(stage: ParsedStage) {
  return stage.kind === "development" || stage.kind === "pull-request"
    ? { enabled: true, previewsEnabled: false }
    : false;
}

export function apiWorkersDev(stage: ParsedStage) {
  return stage.kind === "development" || stage.kind === "pull-request"
    ? { enabled: true, previewsEnabled: false }
    : { enabled: false, previewsEnabled: true };
}
