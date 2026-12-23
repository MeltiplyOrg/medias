import type { ActivityLogInput, ActivityLogPlatform } from "@medias/observability";

export interface ApiActivityLogIds {
  readonly assetId?: string | undefined;
  readonly brandProfileId?: string | undefined;
  readonly distributionId?: string | undefined;
  readonly platform?: ActivityLogPlatform | undefined;
  readonly platformAccountId?: string | undefined;
  readonly postId?: string | undefined;
}

export interface ActivityLogRequestState {
  readonly events: ActivityLogInput[];
  ids: ApiActivityLogIds;
  readonly parentSpanId: string | null;
  readonly spanId: string;
  readonly startedAt: number;
}
