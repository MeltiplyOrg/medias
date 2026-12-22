import { Button } from "@medias/ui/button";
import { WorkspaceSurface } from "@/components/layout/workspace-surface";
import { useI18n } from "@/lib/i18n";

const SAMPLE_CAPTIONS = [
  "Autumn collection launch announcement",
  "Behind the scenes from the studio",
  "Weekly planning notes",
  "A short note on craft",
  "Customer story: the first month",
  "Release notes",
  "Editor sprint recap",
  "Pre-publish checklist",
  "Tonight on the feed",
  "Three hooks worth testing",
  "Studio reset",
  "Launch recap",
];

function SampleNavRow({ label }: { label: string }) {
  return (
    <div className="flex h-control items-center gap-2.25 px-2 text-(length:--font-size-ui)">
      <span className="size-4 bg-muted" />
      <span>{label}</span>
    </div>
  );
}

export function WorkspaceShellSample() {
  const { t } = useI18n();
  return (
    <div className="flex size-full overflow-hidden">
      <div className="hidden h-full w-sidebar shrink-0 flex-col border-r border-line bg-canvas lg:flex">
        <div className="flex h-topbar shrink-0 items-center gap-2 px-3">
          <span className="size-5.5 bg-muted" />
          <span className="text-(length:--font-size-ui) font-semibold">
            {t("Medias Workspace")}
          </span>
        </div>
        <div className="min-h-0 flex-1 px-2">
          <SampleNavRow label={t("Search or jump to…")} />
          <div className="mt-3.5 px-2 py-1.25 text-(length:--font-size-micro) font-semibold uppercase tracking-wide">
            {t("Workspace")}
          </div>
          {[t("Posts"), t("Analytics"), t("Channels"), t("Queues")].map((label) => (
            <SampleNavRow key={label} label={label} />
          ))}
        </div>
        <div className="shrink-0 border-t border-line p-2">
          <SampleNavRow label={t("Help and resources")} />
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
            <span className="text-base font-semibold">{t("Posts")}</span>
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
          <div className="flex items-center justify-end gap-2">
            <Button size="sm" skullet-block="">
              <span className="size-4" />
              {t("Create post")}
            </Button>
          </div>
        </div>
        <WorkspaceSurface title={t("Posts")}>
          <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line px-4 py-2.25 sm:px-6">
            <span className="h-control-sm w-full bg-muted pointer-coarse:h-11 sm:w-auto sm:flex-1" />
            <span className="ml-auto h-control-sm w-24 bg-muted pointer-coarse:h-11" />
            <span className="h-control-sm w-20 bg-muted pointer-coarse:h-11" />
          </div>
          {SAMPLE_CAPTIONS.map((caption) => (
            <div
              key={caption}
              className="flex h-9 shrink-0 items-center gap-3 border-b border-line px-4 text-(length:--font-size-ui) sm:px-6"
            >
              <span className="size-3.5 bg-muted" />
              <span className="truncate">{caption}</span>
            </div>
          ))}
        </WorkspaceSurface>
      </div>
    </div>
  );
}
