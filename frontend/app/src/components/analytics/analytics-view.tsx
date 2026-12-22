import { errorMessage } from "@medias/domain";
import { useEffect, useMemo, useState } from "react";
import { Info, TriangleAlert } from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { Alert } from "@medias/ui/alert";
import { Button } from "@medias/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@medias/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@medias/ui/tabs";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@medias/ui/tooltip";
import { WorkspaceSurface } from "@/components/layout/workspace-surface";
import { useWorkspace } from "@/context/workspace.context";
import { useSessionScope } from "@/hooks/use-session-scope";
import { useI18n } from "@/lib/i18n";
import { usePathname, useRepeatedSearchParams } from "@/lib/navigation";
import { platformDisplayName } from "@/lib/platforms";
import {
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
import { AnalyticsFilters, analyticsRangeLabel } from "./analytics-toolbar";
import { AnalyticsLoadingSkeleton } from "./analytics-loading-skeleton";
import { MetricCards, type Measure } from "./metric-cards";
import {
  BestTimes,
  EngagementGauge,
  FormatShare,
  PlatformShare,
  TopPostsList,
} from "./analytics-overview";
import { cohortTrends, followerSummary } from "./analytics-trends";
import {
  BestTimeHeatmap,
  CohortChart,
  ContentFormatBreakdown,
  FollowerEvolutionChart,
  PlatformBreakdownTable,
} from "./analytics-insights";
import { comparablePlatformRows, PlatformEngagementChart } from "./platform-engagement-chart";
import { TopPostsTable } from "./top-posts-table";
import type { Platform } from "@/types";

function AnalyticsBody({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto pb-16" data-lenis-prevent>
      <div className="flex w-full flex-col gap-3 px-4 pb-8 pt-3 sm:px-6">{children}</div>
    </div>
  );
}

export function AnalyticsView(): React.ReactElement {
  const scope = useSessionScope();
  const { brandProfiles, selectedBrandProfileId, setSelectedBrandProfileId } = useWorkspace();
  const { t, language } = useI18n();
  const pathname = usePathname();
  const searchParams = useRepeatedSearchParams();
  const navigate = useNavigate();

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
  const [view, setView] = useState("overview");
  const [measure, setMeasure] = useState<Measure>("views");
  const dashboard = dashboardQuery.data;
  const followers = dashboard ? followerSummary(dashboard, language) : undefined;
  const shownMeasure = measure === "followers" && !followers ? "views" : measure;
  const posts = postsQuery.data?.posts ?? [];

  const retry = () => {
    void capabilitiesQuery.refetch();
    void accountsQuery.refetch();
    void dashboardQuery.refetch();
    void postsQuery.refetch();
  };

  const loading = referencesPending || dashboardQuery.isPending || postsQuery.isPending;
  const filters = loading ? null : (
    <AnalyticsFilters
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
        const account = (accountsQuery.data ?? []).find((candidate) => candidate.id === accountId);
        updateSearch({
          accountId:
            account && (!nextPlatform || account.platform === nextPlatform) ? accountId : undefined,
          format,
          metric,
          platform: nextPlatform,
          range,
        });
      }}
    />
  );
  const tabbed = !loading && !error && analyticsPlatforms?.length !== 0 && !emptyCopy && summary;

  return (
    <WorkspaceSurface title={t("Analytics")}>
      <AnalyticsBody>
        {filterNormalizationNotice && (
          <Alert variant="warning">
            {t(
              "Some filters in this analytics link were invalid or repeated. They were normalized to the values now shown in the URL.",
            )}
          </Alert>
        )}
        {filters && !tabbed && <div className="flex justify-end">{filters}</div>}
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
            <Tabs value={view} onValueChange={setView} className="flex min-w-0 flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <TabsList aria-label={t("Analytics views")}>
                  <TabsTrigger value="overview">{t("Overview")}</TabsTrigger>
                  <TabsTrigger value="breakdown">{t("Breakdown")}</TabsTrigger>
                  <TabsTrigger value="posts">{t("Posts")}</TabsTrigger>
                </TabsList>
                <div className="ml-auto flex min-w-0 items-center gap-1 text-xs text-ink-3">
                  <p className="min-w-0 text-right">
                    {t("Published {range} · measured as of {end}", {
                      end: formatAnalyticsTimestamp(summary.range.end, language),
                      range: rangeLabel,
                    })}
                  </p>
                  <TooltipProvider>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-6"
                          aria-label={t("About these numbers")}
                        >
                          {stale ? (
                            <TriangleAlert className="size-3.5 text-orange" />
                          ) : (
                            <Info className="size-3.5" />
                          )}
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>
                        <p>
                          {t(
                            "Metrics are cumulative snapshots for posts published in this range, not activity during it.",
                          )}
                        </p>
                        {lastSyncLabel !== null && <p className="mt-1">{lastSyncLabel}</p>}
                      </TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                  {filters}
                </div>
              </div>

              <TabsContent value="overview" className="mt-0 flex min-w-0 flex-col gap-3">
                <MetricCards
                  totals={summary.totals}
                  trends={
                    dashboard ? { ...cohortTrends(dashboard), followers: followers?.trend } : {}
                  }
                  followers={followers}
                  selected={shownMeasure}
                  onSelect={setMeasure}
                />
                {dashboard && (
                  <>
                    <div className="grid gap-3 xl:grid-cols-3">
                      <div className="min-w-0 xl:col-span-2">
                        {shownMeasure === "followers" ? (
                          <FollowerEvolutionChart dashboard={dashboard} />
                        ) : (
                          <CohortChart dashboard={dashboard} measure={shownMeasure} />
                        )}
                      </div>
                      <BestTimes dashboard={dashboard} />
                    </div>
                    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
                      <EngagementGauge dashboard={dashboard} />
                      <PlatformShare dashboard={dashboard} />
                      <FormatShare dashboard={dashboard} />
                      <TopPostsList
                        posts={posts}
                        metric={metric}
                        onViewAll={() => setView("posts")}
                      />
                    </div>
                  </>
                )}
              </TabsContent>

              <TabsContent value="breakdown" className="mt-0 flex min-w-0 flex-col gap-3">
                {dashboard && (
                  <>
                    <Card>
                      <CardHeader className="p-4 pb-0">
                        <CardTitle className="text-sm">{t("Platform breakdown")}</CardTitle>
                      </CardHeader>
                      <CardContent className="p-0 pt-2">
                        <PlatformBreakdownTable dashboard={dashboard} />
                      </CardContent>
                    </Card>
                    <div className="grid gap-3 lg:grid-cols-2">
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
                      <ContentFormatBreakdown dashboard={dashboard} />
                    </div>
                    <BestTimeHeatmap dashboard={dashboard} />
                  </>
                )}
              </TabsContent>

              <TabsContent value="posts" className="mt-0 min-w-0">
                <Card>
                  <CardHeader className="p-4 pb-0">
                    <CardTitle className="text-sm">{t("Top posts")}</CardTitle>
                  </CardHeader>
                  <CardContent className="p-0 pt-2">
                    <TopPostsTable
                      posts={posts}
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
              </TabsContent>
            </Tabs>
          </>
        ) : null}
      </AnalyticsBody>
    </WorkspaceSurface>
  );
}
