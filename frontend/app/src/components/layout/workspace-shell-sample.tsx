import { Button } from "@medias/ui/button";
import { cn } from "@medias/ui/utils";
import { WorkspaceSurface } from "@/components/layout/workspace-surface";
import { PostGridSample } from "@/components/posts/post-grid-sample";
import {
  DEFAULT_GRID_COLUMN_CLASS,
  GRID_VIEWPORT_CLASS,
} from "@/components/posts/post-view-options";
import { useI18n } from "@/lib/i18n";
import { PROFILE_SCOPED_VIEWS, resolveWorkspaceView, workspaceNavItem } from "@/lib/navigation";

function SampleNavRow({ label }: { label: string }) {
  return (
    <div className="flex h-control items-center pl-1.5 text-(length:--font-size-ui)">
      <span className="flex w-10 shrink-0 justify-center">
        <span className="size-4 bg-muted" />
      </span>
      <span>{label}</span>
    </div>
  );
}

function SampleHeading({ label }: { label: string }) {
  return (
    <div className="mt-3 flex h-7 items-center pl-1.5 text-(length:--font-size-micro) font-semibold uppercase tracking-wide">
      {label}
    </div>
  );
}

const SAMPLE_ROWS = [0, 1, 2, 3, 4, 5, 6, 7];

function SamplePostsBody() {
  const view = new URLSearchParams(window.location.search).get("view");
  if (view === "calendar") return <span className="mx-4 mb-4 min-h-0 flex-1 bg-muted sm:mx-6" />;
  if (view === "table")
    return (
      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-hidden px-4 sm:px-6">
        {SAMPLE_ROWS.map((row) => (
          <span key={row} className="h-12 shrink-0 bg-muted" />
        ))}
      </div>
    );
  return (
    <div className={cn(GRID_VIEWPORT_CLASS, "overflow-hidden")}>
      <PostGridSample gridColumnClass={DEFAULT_GRID_COLUMN_CLASS} />
    </div>
  );
}

export function WorkspaceShellSample() {
  const { t } = useI18n();
  const currentView = resolveWorkspaceView(window.location.pathname);
  const title = t(workspaceNavItem(currentView).label);
  return (
    <div className="flex size-full overflow-hidden">
      <div className="hidden h-full w-sidebar shrink-0 flex-col bg-canvas lg:flex">
        <div className="flex h-topbar shrink-0 items-center px-3">
          <span className="flex w-10 shrink-0 justify-center">
            <span className="size-5.5 bg-muted" />
          </span>
          <span className="text-(length:--font-size-ui) font-semibold">Medias</span>
          <span className="mr-2 ml-auto size-4 bg-muted" />
        </div>
        <div className="min-h-0 flex-1 px-1.5">
          <SampleNavRow label={t("Search or jump to…")} />
          <SampleHeading label={t("Content")} />
          {[t("Posts"), t("Analytics"), t("Queues")].map((label) => (
            <SampleNavRow key={label} label={label} />
          ))}
          <SampleHeading label={t("Developer")} />
          {[t("API keys"), t("Logs")].map((label) => (
            <SampleNavRow key={label} label={label} />
          ))}
          <SampleHeading label={t("Connections")} />
          <SampleNavRow label={t("Channels")} />
          <SampleNavRow label={t("All Brand Profiles")} />
        </div>
        <div className="shrink-0 px-1.5 py-2">
          <SampleNavRow label={t("Settings")} />
          <SampleNavRow label={t("Creator")} />
        </div>
      </div>
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <div className="flex h-13 shrink-0 items-center gap-2 border-b border-line bg-surface px-3 sm:h-topbar sm:px-6">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <span className="size-control shrink-0 bg-muted lg:hidden" />
            <span className="size-5 shrink-0 bg-muted lg:hidden" />
            <span className="hidden text-base sm:inline">{t("Workspace")}</span>
            {PROFILE_SCOPED_VIEWS.has(currentView) && (
              <>
                <span className="ml-4 size-6 shrink-0 rounded-full bg-muted" />
                <span className="truncate text-base">{t("All Brand Profiles")}</span>
              </>
            )}
            <span className="ml-4 text-base font-semibold">{title}</span>
          </div>
          <Button
            variant="outline"
            size="sm"
            className="pointer-coarse:min-w-11 lg:hidden"
            skullet-block=""
          >
            <span className="size-3.5" />
            <span className="hidden sm:inline">{t("Search or jump to…")}</span>
          </Button>
        </div>
        <WorkspaceSurface title={title}>
          {currentView === "posts" && (
            <>
              <div className="flex shrink-0 flex-wrap items-center gap-2 px-4 py-2.25 sm:px-6">
                <span className="h-control-sm w-full bg-muted pointer-coarse:h-11 sm:w-auto sm:flex-1" />
                <span className="ml-auto h-control-sm w-24 bg-muted pointer-coarse:h-11" />
                <span className="h-control-sm w-16 bg-muted pointer-coarse:h-11" />
              </div>
              <SamplePostsBody />
            </>
          )}
        </WorkspaceSurface>
      </div>
    </div>
  );
}
