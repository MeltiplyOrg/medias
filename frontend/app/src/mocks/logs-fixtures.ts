import type { ActivityLogEntry } from "@/types";
import { createChannelAndAuditEntries } from "./logs-fixtures-channel-audit";
import { createRecentEventEntries } from "./logs-fixtures-events-recent";
import { createHistoryEventEntries } from "./logs-fixtures-events-history";
import { createFillerEntries } from "./logs-fixtures-filler";
import { createMediaRejectionEntries } from "./logs-fixtures-media";
import {
  createFailedTiktokTraceEntries,
  createInstagramTraceEntries,
} from "./logs-fixtures-publishing";

export { LOGS_PREVIEW_ENTRY_IDS, LOGS_PREVIEW_TRACE_IDS } from "./logs-fixture-support";

export interface LogsFixtures {
  entries: ActivityLogEntry[];
  traces: ReadonlyMap<string, ActivityLogEntry[]>;
}

export function createLogsFixtures(now: number): LogsFixtures {
  const entries = [
    ...createFailedTiktokTraceEntries(now),
    ...createInstagramTraceEntries(now),
    ...createMediaRejectionEntries(now),
    ...createChannelAndAuditEntries(now),
    ...createRecentEventEntries(now),
    ...createHistoryEventEntries(now),
    ...createFillerEntries(now),
  ].sort((left, right) => Date.parse(right.occurred_at) - Date.parse(left.occurred_at));

  const grouped = new Map<string, ActivityLogEntry[]>();
  for (const entry of entries) {
    const group = grouped.get(entry.trace_id);
    if (group) group.push(entry);
    else grouped.set(entry.trace_id, [entry]);
  }
  const traces = new Map<string, ActivityLogEntry[]>();
  for (const [traceId, spans] of grouped) {
    const ordered = [...spans].sort(
      (left, right) => Date.parse(left.occurred_at) - Date.parse(right.occurred_at),
    );
    const count = ordered.length;
    for (const span of ordered) span.trace_span_count = count;
    traces.set(traceId, ordered);
  }
  return { entries, traces };
}
