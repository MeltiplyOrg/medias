import { errorMessage } from "@meltiply/domain";
import { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { TriangleAlert } from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { Alert } from "@meltiply/ui/alert";
import { Button } from "@meltiply/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@meltiply/ui/card";
import { WorkspaceSurface } from "@/components/layout/workspace-surface";
import { useWorkspace } from "@/context/workspace.context";
import { useSessionScope } from "@/hooks/use-session-scope";
import { useI18n } from "@/lib/i18n";
import { usePathname, useRepeatedSearchParams } from "@/lib/navigation";
import { platformDisplayName } from "@/lib/platforms";
import {
  invalidateQueryKeys,
  queryKeys,
  useAnalyticsPosts,
  useAnalyticsDashboard,
  useAnalyticsHistoricalPresence,
  usePlatformCapabilities,
  usePlatforms,
} from "@/lib/queries";
import {
  ANALYTICS_INITIAL_LIMIT,
  formatAnalyticsSearchParams,
  formatAnalyticsTimestamp,
  isAnalyticsStale,
  nextAnalyticsLimit,
  analyticsEmptyStateCopy,
  inspectAnalyticsSearchParams,
  resolveAnalyticsEmptyState,
} from "./analytics-helpers";
import { AnalyticsEmpty } from "./analytics-empty";
import { AnalyticsToolbar, analyticsRangeLabel } from "./analytics-toolbar";
import { AnalyticsLoadingSkeleton } from "./analytics-loading-skeleton";
import { MetricCards } from "./metric-cards";
import {
  BestTimeHeatmap,
  ContentFormatBreakdown,
  FollowerEvolutionChart,
  PerformanceTrendChart,
  PlatformBreakdownTable,
  PostsOverTimeChart,
} from "./analytics-insights";
import { comparablePlatformRows, PlatformEngagementChart } from "./platform-engagement-chart";
import { TopPostsTable } from "./top-posts-table";
import type { Platform } from "@/types";

function AnalyticsBody({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto" data-lenis-prevent>
      <div className="flex w-full flex-col gap-3 px-4 pb-8 pt-3 sm:px-6">{children}</div>
    </div>
  );
}

export function AnalyticsView(): React.ReactElement {
  const scope = useSessionScope();
  const { brandProfiles, selectedBrandProfile, selectedBrandProfileId, setSelectedBrandProfileId } =
    useWorkspace();
  const { t, language } = useI18n();
  const pathname = usePathname();
  const searchParams = useRepeatedSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const capabilitiesQuery = usePlatformCapabilities(scope);
  const accountsQuery = usePlatforms(scope);
  const analyticsPlatforms: readonly Platform[] | undefined = useMemo(
    () =>
      capabilitiesQuery.data
        ?.filter((capability) => capability.analytics)
        .map((capability) => capability.platform),
    [capabilitiesQuery.data],
  );
  const searchInspection = useMemo(
    () => inspectAnalyticsSearchParams(searchParams, analyticsPlatforms),
    [analyticsPlatforms, searchParams],
  );
  const { accountId, format, range, platform, metric } = searchInspection.filters;
  const [filterNormalizationNotice, setFilterNormalizationNotice] = useState(false);

  useEffect(() => {
    if (searchInspection.issues.length === 0) return;
    const showNotice = () => setFilterNormalizationNotice(true);
    if (searchParams.toString() === searchInspection.normalizedSearch) {
      void Promise.resolve().then(showNotice);
    } else {
      void Promise.resolve(
        navigate({
          href: `${pathname}?${searchInspection.normalizedSearch}`,
          replace: true,
        }),
      ).then(showNotice);
    }
  }, [navigate, pathname, searchInspection, searchParams]);

  const limitKey = `${range}|${platform ?? ""}|${accountId ?? ""}|${format ?? ""}|${metric}|${scope.brandProfileId ?? ""}`;
  const [limitState, setLimitState] = useState({
    key: limitKey,
    limit: ANALYTICS_INITIAL_LIMIT,
  });
  const limit = limitState.key === limitKey ? limitState.limit : ANALYTICS_INITIAL_LIMIT;
  const setLimit = (nextLimit: number) => setLimitState({ key: limitKey, limit: nextLimit });

  const analyticsFilters = {
    account_id: accountId,
    format,
    platform,
    range,
  } as const;
  const dashboardQuery = useAnalyticsDashboard(scope, analyticsFilters);
  const postsQuery = useAnalyticsPosts(scope, {
    ...analyticsFilters,
    limit,
    metric,
    offset: 0,
  });

  const updateSearch = (next: {
    accountId: string | undefined;
    format: typeof format;
    metric: typeof metric;
    platform: Platform | undefined;
    range: typeof range;
  }) => {
    setFilterNormalizationNotice(false);
    void navigate({ href: `${pathname}?${formatAnalyticsSearchParams(next)}` });
  };

  const connectedPlatforms = new Set(
    (accountsQuery.data ?? [])
      .filter(
        (account) =>
          account.connection_status === "connected" || account.connection_status === "expiring",
      )
      .map((account) => account.platform),
  );
  const capableConnectedPlatforms = (analyticsPlatforms ?? []).filter((candidate) =>
    connectedPlatforms.has(candidate),
  );
  const referencesPending = capabilitiesQuery.isPending || accountsQuery.isPending;
  const referenceError = capabilitiesQuery.error ?? accountsQuery.error;
  const referencesResolved = !referencesPending && referenceError === null;
  const error = dashboardQuery.error ?? postsQuery.error ?? referenceError;
  const refreshing =
    (dashboardQuery.isFetching || postsQuery.isFetching) && !dashboardQuery.isPending;
  const scopeLabel = selectedBrandProfile?.name ?? t("All Brand Profiles");
  const summary = dashboardQuery.data?.cohort;
  const lastSyncedAt = summary?.last_synced_at ?? null;
  const noAnalyticsProviders = referencesResolved && analyticsPlatforms?.length === 0;
  const channelDisconnected =
    referencesResolved && !noAnalyticsProviders && capableConnectedPlatforms.length === 0;
  const lastSyncLabel =
    lastSyncedAt === null
      ? !referencesResolved || noAnalyticsProviders
        ? null
        : channelDisconnected
          ? t("No analytics-capable Channel connected")
          : t("Not synced yet")
      : t("Last synced {time}", {
          time: formatAnalyticsTimestamp(lastSyncedAt, language),
        });
  const stale = isAnalyticsStale(lastSyncedAt);
  const unsupportedNames = (summary?.unsupported_platforms ?? [])
    .map(platformDisplayName)
    .join(", ");
  const emptyState = summary ? resolveAnalyticsEmptyState(summary) : null;
  const historicalPresenceQuery = useAnalyticsHistoricalPresence(
    scope,
    emptyState === "no-posts" && channelDisconnected,
  );
  const emptyCopy = emptyState
    ? analyticsEmptyStateCopy(
        emptyState,
        {
          capableConnectedCount: capableConnectedPlatforms.length,
          historicalPosts: historicalPresenceQuery.data,
        },
        t,
      )
    : null;
  const comparableRowCount = summary
    ? comparablePlatformRows(summary.by_platform, summary.unsupported_platforms).length
    : 0;
  const showComparison = platform === undefined && comparableRowCount > 1;
  const rangeLabel = analyticsRangeLabel(range, t);

  const refresh = () => {
    void invalidateQueryKeys(queryClient, [queryKeys.analytics()]);
  };
  const retry = () => {
    void capabilitiesQuery.refetch();
    void accountsQuery.refetch();
    void dashboardQuery.refetch();
    void postsQuery.refetch();
  };

  const loading = referencesPending || dashboardQuery.isPending || postsQuery.isPending;
  const lastSyncStatus =
    summary && lastSyncLabel !== null ? (
      <span
        className="flex items-center gap-1.5 text-xs tabular-nums text-ink-3"
        aria-live="polite"
      >
        {stale && <TriangleAlert className="size-3.5 text-orange" aria-hidden="true" />}
        <span className={stale ? "text-orange" : undefined}>{lastSyncLabel}</span>
        {refreshing && <span className="text-ink-3">{t("Refreshing…")}</span>}
      </span>
    ) : null;

  const description = t("{profile} · Performance for published posts in this workspace.", {
    profile: scopeLabel,
  });

  return (
    <WorkspaceSurface title={t("Analytics")} description={description} actions={lastSyncStatus}>
      {!loading && (
        <AnalyticsToolbar
          accounts={accountsQuery.data ?? []}
          brandProfiles={brandProfiles}
          selectedBrandProfileId={selectedBrandProfileId}
          onBrandProfileChange={(id) => {
            setSelectedBrandProfileId(id);
            updateSearch({ accountId: undefined, format, metric, platform, range });
          }}
          onResetFilters={() => {
            setSelectedBrandProfileId(null);
            updateSearch({
              accountId: undefined,
              format: undefined,
              metric,
              platform: undefined,
              range: "30d",
            });
          }}
          platforms={analyticsPlatforms ?? []}
          selectedAccountId={accountId}
          selectedFormat={format}
          selectedRange={range}
          selectedPlatform={platform}
          refreshing={refreshing}
          onAccountChange={(nextAccountId) => {
            const account = (accountsQuery.data ?? []).find(
              (candidate) => candidate.id === nextAccountId,
            );
            updateSearch({
              accountId: nextAccountId,
              format,
              metric,
              platform: account ? account.platform : platform,
              range,
            });
          }}
          onFormatChange={(nextFormat) =>
            updateSearch({ accountId, format: nextFormat, metric, platform, range })
          }
          onRangeChange={(nextRange) =>
            updateSearch({ accountId, format, metric, platform, range: nextRange })
          }
          onPlatformChange={(nextPlatform) => {
            const account = (accountsQuery.data ?? []).find(
              (candidate) => candidate.id === accountId,
            );
            updateSearch({
              accountId:
                account && (!nextPlatform || account.platform === nextPlatform)
                  ? accountId
                  : undefined,
              format,
              metric,
              platform: nextPlatform,
              range,
            });
          }}
          onRefresh={refresh}
        />
      )}
      <AnalyticsBody>
        {filterNormalizationNotice && (
          <Alert variant="warning">
            {t(
              "Some filters in this analytics link were invalid or repeated. They were normalized to the values now shown in the URL.",
            )}
          </Alert>
        )}
        {loading ? (
          <AnalyticsLoadingSkeleton />
        ) : error ? (
          <Alert variant="destructive" className="flex-col gap-2">
            <div>
              <p className="font-medium">{t("Analytics could not be loaded")}</p>
              <p className="mt-0.5 text-xs">
                {errorMessage(error, t("We could not load analytics."))}
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="self-start"
              onClick={retry}
            >
              {t("Retry")}
            </Button>
          </Alert>
        ) : analyticsPlatforms?.length === 0 ? (
          <AnalyticsEmpty
            title={t("No analytics-capable providers are configured.")}
            description={t(
              "Ask the deployment administrator to configure a provider whose analytics support is available, then try again.",
            )}
          />
        ) : emptyCopy ? (
          <AnalyticsEmpty
            title={emptyCopy.title}
            description={emptyCopy.description}
            showChannelsLink={emptyCopy.showChannelsLink}
          />
        ) : summary ? (
          <>
            {channelDisconnected && (
              <Alert variant="info">
                {t(
                  "No analytics-capable Channel is currently connected. Stored metrics remain visible, but they are no longer syncing.",
                )}
              </Alert>
            )}
            {summary.partial && (
              <Alert variant="warning">
                {t("Partial data: no analytics are available for {platforms}.", {
                  platforms: unsupportedNames,
                })}
              </Alert>
            )}
            {stale && lastSyncedAt && (
              <Alert variant="warning">
                {t("Analytics may be behind: the last sync was {time}.", {
                  time: formatAnalyticsTimestamp(lastSyncedAt, language),
                })}
              </Alert>
            )}
            <MetricCards totals={summary.totals} />
            <p className="text-xs text-ink-3">
              {t("Published {range} · measured as of {end}", {
                end: formatAnalyticsTimestamp(summary.range.end, language),
                range: rangeLabel,
              })}
            </p>
            <p className="text-xs text-ink-3">
              {t(
                "Metrics are cumulative snapshots for posts published in this range, not activity during it.",
              )}
            </p>
            {dashboardQuery.data && (
              <>
                <PerformanceTrendChart dashboard={dashboardQuery.data} />
                <div className="grid gap-4 lg:grid-cols-2">
                  {showComparison && (
                    <Card className="flex h-full flex-col">
                      <CardHeader className="p-4 pb-0">
                        <CardTitle className="text-sm">{t("Engagement by platform")}</CardTitle>
                      </CardHeader>
                      <CardContent className="flex flex-1 flex-col p-4">
                        <PlatformEngagementChart
                          rows={summary.by_platform}
                          rangeLabel={rangeLabel}
                          unsupportedPlatforms={summary.unsupported_platforms}
                        />
                      </CardContent>
                    </Card>
                  )}
                  <PostsOverTimeChart dashboard={dashboardQuery.data} />
                  <FollowerEvolutionChart dashboard={dashboardQuery.data} />
                  <ContentFormatBreakdown dashboard={dashboardQuery.data} />
                </div>
                <BestTimeHeatmap dashboard={dashboardQuery.data} />
                <Card>
                  <CardHeader className="p-4 pb-0">
                    <CardTitle className="text-sm">{t("Platform breakdown")}</CardTitle>
                  </CardHeader>
                  <CardContent className="p-0 pt-2">
                    <PlatformBreakdownTable dashboard={dashboardQuery.data} />
                  </CardContent>
                </Card>
              </>
            )}
            <Card>
              <CardHeader className="p-4 pb-0">
                <CardTitle className="text-sm">{t("Top posts")}</CardTitle>
              </CardHeader>
              <CardContent className="p-0 pt-2">
                <TopPostsTable
                  posts={postsQuery.data?.posts ?? []}
                  metric={metric}
                  limit={limit}
                  hasMore={postsQuery.data?.has_more ?? false}
                  loadingMore={postsQuery.isFetching && !postsQuery.isPending}
                  onMetricChange={(nextMetric) =>
                    updateSearch({ accountId, format, metric: nextMetric, platform, range })
                  }
                  onLoadMore={() => setLimit(nextAnalyticsLimit(limit))}
                />
              </CardContent>
            </Card>
          </>
        ) : null}
      </AnalyticsBody>
    </WorkspaceSurface>
  );
}
