import { useEffect, useMemo, useRef, useState, type FormEvent, useEffectEvent } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { fromDate, parseDate, toCalendarDate } from "@internationalized/date";
import { canonicalizeTimeZone } from "@medias/domain";
import { CalendarClock, MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@medias/ui/button";
import { Empty, EmptyDescription, EmptyIcon } from "@medias/ui/empty";
import { Input } from "@medias/ui/input";
import { Alert } from "@medias/ui/alert";
import { MeasuredSkeleton } from "@medias/ui/measured-skeleton";
import { MorphingText } from "@medias/ui/morphing-text";
import { toast } from "@medias/ui/toast";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@medias/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@medias/ui/dropdown-menu";
import { SidebarGlideHighlight } from "@medias/ui/sidebar-glide-highlight";
import { cn } from "@medias/ui/utils";
import {
  CenterDialog,
  CenterDialogContent,
  CenterDialogHeader,
  CenterDialogTitle,
  CenterDialogDescription,
  CenterDialogFooter,
} from "@medias/ui/center-dialog";
import {
  CenterAlertDialog,
  CenterAlertDialogContent,
  CenterAlertDialogHeader,
  CenterAlertDialogTitle,
  CenterAlertDialogDescription,
  CenterAlertDialogFooter,
  CenterAlertDialogCancel,
  CenterAlertDialogAction,
} from "@medias/ui/center-alert-dialog";
import { useMediasAuth } from "@/components/auth/auth-provider";
import { useWorkspace } from "@/context/workspace.context";
import { WorkspaceSurface } from "@/components/layout/workspace-surface";
import { useSmoothScrollContainer } from "@/components/layout/smooth-scroll";
import { useSessionScope } from "@/hooks/use-session-scope";
import {
  useCreateQueue,
  useUpdateQueue,
  useDeleteQueue,
  useQueue,
  useQueues,
  useQueuesByProfile,
  useRemovePostFromQueue,
} from "@/lib/queries";
import { useI18n } from "@/lib/i18n";
import { IslandAction, PageIsland } from "@/components/layout/page-island";
import { ProfileFace } from "@/components/workspace/profile-face";
import { queueValidationErrorMessage, userFacingErrorMessage } from "@/lib/frontend-errors";
import { useSearchParams } from "@/lib/navigation";
import { queueCalendarParams, type QueueCalendarPeriod } from "@/lib/queues-search";
import type { PublishingQueue, Post } from "@/types";
import { QueueCalendar } from "@/components/posts/queue-calendar";
import { TimeOfDayField } from "@/components/posts/time-of-day-field";
import { QueueTimezonePicker } from "@/components/posts/queue-timezone-picker";
import {
  CodepointCount,
  InputError,
  singleLineInputError,
} from "@/components/workspace/codepoint-input";

function QueueLayoutSample() {
  return (
    <div className="flex flex-col lg:flex-row">
      <div className="space-y-1 px-4 py-4 lg:w-80 lg:px-2.5">
        {[0, 1, 2].map((key) => (
          <div key={key} className="flex h-11 items-center gap-2.5 px-2">
            <span className="size-4 shrink-0 rounded-chip bg-muted" />
            <span className="h-3.5 w-36 rounded-chip bg-muted" />
          </div>
        ))}
      </div>
      <div className="min-w-0 flex-1 space-y-3 p-4">
        <span className="block h-4 w-44 rounded-chip bg-muted" />
        <span className="block h-3 w-72 max-w-full rounded-chip bg-muted" />
        <div className="h-96 rounded-card bg-muted" />
      </div>
    </div>
  );
}

function queueWeekdayLabels(language: string): string[] {
  const formatter = new Intl.DateTimeFormat(language, { weekday: "long", timeZone: "UTC" });
  return Array.from({ length: 7 }, (_, weekday) =>
    formatter.format(new Date(Date.UTC(2023, 0, 1 + weekday))),
  );
}

export function QueueEditor({
  queue,
  brandProfileId,
  onSaved,
  open,
  onOpenChange,
}: {
  queue: PublishingQueue | null;
  brandProfileId: string;
  onSaved: () => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t, language } = useI18n();
  const weekdayLabels = useMemo(() => queueWeekdayLabels(language), [language]);
  const scope = useSessionScope();
  const create = useCreateQueue(scope);
  const update = useUpdateQueue(scope);
  const [name, setName] = useState(queue?.name ?? "");
  const [timezonePanelOpen, setTimezonePanelOpen] = useState(false);
  const [timezone, setTimezone] = useState(
    queue?.timezone ?? canonicalizeTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone),
  );
  const [slots, setSlots] = useState(() =>
    (queue?.slots ?? [{ weekday: 1, time: "09:00" }]).map((slot) => ({
      ...slot,
      key: crypto.randomUUID(),
    })),
  );
  const [error, setError] = useState<string | null>(null);
  const [editingTimeKeys, setEditingTimeKeys] = useState<readonly string[]>([]);
  const nameError = singleLineInputError(name, 100, t, { rejectDirectionalControls: true });
  const busy = create.isPending || update.isPending;
  const timeEditing = editingTimeKeys.length > 0;
  function setSlotTimeEditing(key: string, editing: boolean) {
    setEditingTimeKeys((previous) =>
      editing
        ? previous.includes(key)
          ? previous
          : [...previous, key]
        : previous.filter((entry) => entry !== key),
    );
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (nameError) {
      setError(nameError);
      return;
    }
    if (timeEditing) return;
    const input = {
      brand_profile_id: brandProfileId,
      name: name.trim(),
      timezone,
      slots: slots.map(({ weekday, time }) => ({ weekday, time })),
    };
    try {
      if (queue) await update.mutateAsync({ id: queue.id, input });
      else await create.mutateAsync(input);
      toast(queue ? t("Save Queue") : t("Create Queue"), {
        description: name.trim(),
        variant: "success",
      });
      onSaved();
    } catch (cause) {
      setError(queueValidationErrorMessage(cause, language));
    }
  }
  return (
    <CenterDialog
      open={open}
      onOpenChange={(next) => {
        if (!busy) onOpenChange(next);
      }}
    >
      <CenterDialogContent
        closeLabel={t("Close")}
        onEscapeKeyDown={(event) => {
          if (busy || timezonePanelOpen) event.preventDefault();
        }}
        onInteractOutside={(event) => {
          if (busy) event.preventDefault();
        }}
      >
        <CenterDialogHeader>
          <CenterDialogTitle>{queue ? t("Edit Queue") : t("Create Queue")}</CenterDialogTitle>
          <CenterDialogDescription>
            {t(
              "Recurring slots assign times automatically. Editing this plan does not move existing reservations.",
            )}
          </CenterDialogDescription>
        </CenterDialogHeader>
        <form
          onSubmit={(event) => {
            void submit(event);
          }}
          className="space-y-4"
        >
          <fieldset disabled={busy} className="space-y-4">
            <div className="grid gap-1.5 text-sm">
              <div className="flex items-center justify-between gap-3">
                <label htmlFor="queue-name">{t("Queue name")}</label>
                <CodepointCount id="queue-name-count" value={name} limit={100} />
              </div>
              <Input
                id="queue-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                required
                aria-describedby="queue-name-count queue-name-error"
                aria-invalid={nameError !== null}
              />
              <InputError id="queue-name-error" message={nameError} />
            </div>
            <QueueTimezonePicker
              value={timezone}
              onChange={setTimezone}
              onOpenChange={setTimezonePanelOpen}
              disabled={busy}
            />
            <p className="text-xs text-ink-3">
              {t(
                "Use an IANA timezone, for example America/New_York. Nonexistent DST slots are skipped; repeated times use the later occurrence.",
              )}
            </p>
            <div className="space-y-2" role="group" aria-label={t("Weekly slots")}>
              <div className="max-h-72 space-y-2 overflow-y-auto overscroll-contain pr-1">
                {slots.map((slot, index) => (
                  <div key={slot.key} className="flex min-w-0 flex-wrap items-end gap-2">
                    <label className="min-w-32 flex-1 text-xs">
                      {t("Weekday {number}", { number: index + 1 })}
                      <Select
                        value={String(slot.weekday)}
                        onValueChange={(value) =>
                          setSlots((previous) =>
                            previous.map((entry) =>
                              entry.key === slot.key ? { ...entry, weekday: Number(value) } : entry,
                            ),
                          )
                        }
                      >
                        <SelectTrigger aria-label={t("Weekday {number}", { number: index + 1 })}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {weekdayLabels.map((day, weekday) => (
                            <SelectItem key={day} value={String(weekday)}>
                              {day}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </label>
                    <div className="min-w-28 flex-1">
                      <TimeOfDayField
                        label={t("Slot time {number}", { number: index + 1 })}
                        value={slot.time}
                        disabled={busy}
                        required
                        onChange={(time) =>
                          setSlots((previous) =>
                            previous.map((entry) =>
                              entry.key === slot.key ? { ...entry, time } : entry,
                            ),
                          )
                        }
                        onEditingChange={(editing) => setSlotTimeEditing(slot.key, editing)}
                      />
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      disabled={slots.length === 1}
                      onClick={() => {
                        setSlotTimeEditing(slot.key, false);
                        setSlots((previous) => previous.filter((entry) => entry.key !== slot.key));
                      }}
                      aria-label={t("Remove slot {number}", { number: index + 1 })}
                    >
                      {t("Remove")}
                    </Button>
                  </div>
                ))}
              </div>
              <Button
                type="button"
                variant="outline"
                disabled={slots.length >= 168}
                onClick={() =>
                  setSlots((previous) => [
                    ...previous,
                    { weekday: 1, time: "09:00", key: crypto.randomUUID() },
                  ])
                }
              >
                <Plus />
                {t("Add slot")}
              </Button>
            </div>
          </fieldset>
          {error && (
            <Alert variant="destructive" role="alert">
              {error}
            </Alert>
          )}
          <CenterDialogFooter>
            <Button
              type="submit"
              disabled={busy || !name.trim() || nameError !== null || timeEditing}
            >
              <MorphingText
                value={busy ? t("Saving…") : t("Save Queue")}
                locale={language}
                morphDigits={false}
              />
            </Button>
          </CenterDialogFooter>
        </form>
      </CenterDialogContent>
    </CenterDialog>
  );
}

function QueueActions({
  queue,
  onEdit,
  onDelete,
}: {
  queue: PublishingQueue;
  onEdit: (queue: PublishingQueue) => void;
  onDelete: (queue: PublishingQueue) => void;
}) {
  const { t } = useI18n();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          data-glide-ignore=""
          className="relative z-10 shrink-0"
          aria-label={t("Actions for {name}", { name: queue.name })}
        >
          <MoreHorizontal className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={() => onEdit(queue)}>
          <Pencil className="size-3.5" />
          {t("Edit Queue")}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem className="text-red focus:text-red" onSelect={() => onDelete(queue)}>
          <Trash2 className="size-3.5" />
          {t("Delete Queue")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

type Confirmation =
  | { kind: "delete"; queue: PublishingQueue }
  | { kind: "remove"; queue: PublishingQueue; post: Post };

export default function QueuesPage() {
  const { t, language } = useI18n();
  const scope = useSessionScope();
  const { brandProfileSelectionVersion } = useMediasAuth();
  const navigate = useNavigate();
  const searchParams = useSearchParams();
  const urlCalendar = useMemo(() => queueCalendarParams(searchParams), [searchParams]);
  const scrollRef = useSmoothScrollContainer();
  const queueListRef = useRef<HTMLDivElement>(null);
  const {
    brandProfiles,
    selectedBrandProfileId,
    setSelectedBrandProfileId,
    canManageConfiguration,
    isLoading: workspaceLoading,
  } = useWorkspace();
  const urlBrandProfileId = brandProfiles.find(
    (profile) => profile.id === urlCalendar.brandProfileId,
  )?.id;
  const shouldResolveLinkedQueue =
    urlCalendar.queueId !== undefined &&
    urlBrandProfileId === undefined &&
    selectedBrandProfileId !== null;
  const linkedQueue = useQueue(scope, urlCalendar.queueId ?? null, shouldResolveLinkedQueue);
  const resolvedBrandProfileId = shouldResolveLinkedQueue
    ? brandProfiles.find((profile) => profile.id === linkedQueue.data?.brand_profile_id)?.id
    : undefined;
  const soleBrandProfileId = brandProfiles.length === 1 ? brandProfiles[0]?.id : undefined;
  const activeProfileId =
    urlBrandProfileId ??
    resolvedBrandProfileId ??
    brandProfiles.find((profile) => profile.id === selectedBrandProfileId)?.id ??
    soleBrandProfileId ??
    null;
  const resolvingLinkedQueue = shouldResolveLinkedQueue && linkedQueue.isPending;
  const plans = useQueues(scope, activeProfileId, !resolvingLinkedQueue);
  const overview = activeProfileId === null && brandProfiles.length > 1;
  const byProfile = useQueuesByProfile(
    scope,
    overview ? brandProfiles.map((profile) => profile.id) : [],
  );
  const groups = overview
    ? byProfile.groups.filter((group) => group.queues.length > 0)
    : [
        {
          brandProfileId: activeProfileId ?? "",
          queues: plans.data?.pages.flatMap((page) => page.items) ?? [],
          truncated: false,
        },
      ];
  const queues = groups.flatMap((group) => group.queues);
  const loadingQueues = overview ? byProfile.isPending : plans.isPending;
  const queuesError = overview ? byProfile.error : plans.error;
  const profileName = (id: string) =>
    brandProfiles.find((profile) => profile.id === id)?.name ?? "";
  const selected = queues.find((queue) => queue.id === urlCalendar.queueId) ?? queues[0] ?? null;
  const linkedQueueLoaded = queues.some((queue) => queue.id === urlCalendar.queueId);
  const { fetchNextPage, hasNextPage, isError, isFetchingNextPage, isPending } = plans;
  useEffect(() => {
    if (
      urlCalendar.queueId &&
      !resolvingLinkedQueue &&
      !linkedQueueLoaded &&
      hasNextPage &&
      !isFetchingNextPage &&
      !isPending &&
      !isError
    ) {
      void fetchNextPage();
    }
  }, [
    urlCalendar.queueId,
    resolvingLinkedQueue,
    linkedQueueLoaded,
    hasNextPage,
    isFetchingNextPage,
    isPending,
    isError,
    fetchNextPage,
  ]);
  const missingLinkedQueue =
    urlCalendar.queueId !== undefined &&
    !resolvingLinkedQueue &&
    !linkedQueueLoaded &&
    !loadingQueues &&
    (overview || (!plans.hasNextPage && plans.data !== undefined));
  const calendarPeriod = urlCalendar.period ?? "week";
  const calendarTimeZone = selected?.timezone ?? "UTC";
  let calendarAnchor = toCalendarDate(fromDate(new Date(), calendarTimeZone));
  if (urlCalendar.date) {
    try {
      calendarAnchor = parseDate(urlCalendar.date);
    } catch {
      calendarAnchor = toCalendarDate(fromDate(new Date(), calendarTimeZone));
    }
  }
  function updateUrlCalendar(
    changes: {
      queueId?: string | null;
      brandProfileId?: string | null;
      date?: string | null;
      period?: QueueCalendarPeriod | null;
      viewTransition?: boolean;
    },
    replace = false,
  ) {
    const params = new URLSearchParams(searchParams);
    const write = (
      key: "queue_id" | "brand_profile_id" | "date" | "period",
      value: string | null | undefined,
    ) => {
      if (value === undefined) return;
      if (value === null) params.delete(key);
      else params.set(key, value);
    };
    write("queue_id", changes.queueId);
    write("date", changes.date);
    write("period", changes.period);
    write(
      "brand_profile_id",
      changes.brandProfileId === undefined ? activeProfileId : changes.brandProfileId,
    );
    const query = params.toString();
    void navigate({
      href: `/queues${query ? `?${query}` : ""}`,
      replace,
      viewTransition: changes.viewTransition,
    });
  }
  const linkedProfileId = urlBrandProfileId ?? resolvedBrandProfileId;
  const adoptLinkedProfile = useEffectEvent((profileId: string) => {
    if (profileId !== selectedBrandProfileId) setSelectedBrandProfileId(profileId);
  });
  useEffect(() => {
    if (linkedProfileId) adoptLinkedProfile(linkedProfileId);
  }, [linkedProfileId]);
  const handledBrandProfileSelectionVersion = useRef(brandProfileSelectionVersion);
  useEffect(() => {
    if (handledBrandProfileSelectionVersion.current === brandProfileSelectionVersion) return;
    if (
      selectedBrandProfileId !== null &&
      !brandProfiles.some((profile) => profile.id === selectedBrandProfileId)
    )
      return;
    handledBrandProfileSelectionVersion.current = brandProfileSelectionVersion;
    if (searchParams.get("brand_profile_id") === selectedBrandProfileId) return;
    const params = new URLSearchParams(searchParams);
    params.delete("queue_id");
    if (selectedBrandProfileId === null) params.delete("brand_profile_id");
    else params.set("brand_profile_id", selectedBrandProfileId);
    const query = params.toString();
    void navigate({ href: `/queues${query ? `?${query}` : ""}`, replace: true });
  }, [brandProfileSelectionVersion, brandProfiles, navigate, searchParams, selectedBrandProfileId]);

  function changeCalendar(
    anchor: typeof calendarAnchor,
    period: QueueCalendarPeriod,
    viewTransition = false,
  ) {
    updateUrlCalendar({ date: anchor.toString(), period, viewTransition });
  }
  const [editor, setEditor] = useState<{
    queue: PublishingQueue | null;
    key: string;
    brandProfileId: string;
  } | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const remove = useRemovePostFromQueue(scope);
  const retire = useDeleteQueue(scope);
  const busy = remove.isPending || retire.isPending;
  function createQueue(brandProfileId: string) {
    setEditor({ queue: null, key: crypto.randomUUID(), brandProfileId });
    setEditorOpen(true);
  }
  function editQueue(queue: PublishingQueue) {
    setEditor({ queue, key: crypto.randomUUID(), brandProfileId: queue.brand_profile_id });
    setEditorOpen(true);
  }
  function deleteQueue(queue: PublishingQueue) {
    setConfirmation({ kind: "delete", queue });
    setActionError(null);
    setConfirmOpen(true);
  }
  async function confirm() {
    if (!confirmation || busy) return;
    setActionError(null);
    try {
      if (confirmation.kind === "delete") {
        await retire.mutateAsync({
          id: confirmation.queue.id,
          brandProfileId: confirmation.queue.brand_profile_id,
        });
        if (selected?.id === confirmation.queue.id) updateUrlCalendar({ queueId: null }, true);
        toast(t("Delete Queue"), {
          description: confirmation.queue.name,
          variant: "success",
        });
      } else {
        await remove.mutateAsync({
          queueId: confirmation.queue.id,
          postId: confirmation.post.id,
          brandProfileId: confirmation.queue.brand_profile_id,
        });
        toast(t("Remove from Queue"), {
          description: confirmation.queue.name,
          variant: "success",
        });
      }
      setConfirmOpen(false);
    } catch (cause) {
      setActionError(userFacingErrorMessage(cause, language));
    }
  }
  return (
    <WorkspaceSurface title={t("Queues")}>
      {canManageConfiguration && (activeProfileId || overview) && (
        <PageIsland>
          <IslandAction
            icon={Plus}
            label={t("Create Queue")}
            onClick={activeProfileId ? () => createQueue(activeProfileId) : undefined}
            choices={
              overview
                ? brandProfiles.map((profile) => ({
                    id: profile.id,
                    label: profile.name,
                    onSelect: () => createQueue(profile.id),
                  }))
                : undefined
            }
          />
        </PageIsland>
      )}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto overscroll-contain pb-16 lg:overflow-hidden">
        <div className="flex min-h-0 flex-1 flex-col">
          {!activeProfileId && !overview ? (
            <div className="p-4 sm:p-6">
              {workspaceLoading ? (
                <MeasuredSkeleton label={t("Loading Queues…")} sample={<QueueLayoutSample />} />
              ) : (
                <Alert>
                  {t(
                    "No Brand Profiles yet. Ask a workspace admin to create one, or use Create Brand Profile if you are an admin.",
                  )}
                  {canManageConfiguration && (
                    <Button asChild variant="outline" className="mt-3">
                      <Link to="/channels">{t("Channels")}</Link>
                    </Button>
                  )}
                </Alert>
              )}
            </div>
          ) : loadingQueues ? (
            <MeasuredSkeleton label={t("Loading Queues…")} sample={<QueueLayoutSample />} />
          ) : queuesError ? (
            <div className="p-4 sm:p-6">
              <Alert variant="destructive">{userFacingErrorMessage(queuesError, language)}</Alert>
            </div>
          ) : queues.length === 0 ? (
            <div className="p-4 sm:p-6">
              <Empty>
                <EmptyIcon>
                  <CalendarClock className="size-5" aria-hidden="true" />
                </EmptyIcon>
                <EmptyDescription>
                  {t("No Queues yet. Create a plan, then choose Queue in the composer.")}
                </EmptyDescription>
              </Empty>
            </div>
          ) : (
            <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
              <section
                aria-label={t("Publishing Queues")}
                ref={scrollRef}
                data-lenis-prevent=""
                className="max-h-52 min-h-0 min-w-0 shrink-0 overflow-y-auto px-4 py-2 lg:max-h-none lg:w-80 lg:px-2.5 lg:py-4"
              >
                <h2 className="hidden px-2 pb-2 text-(length:--font-size-micro) font-semibold uppercase tracking-wide text-ink-3 lg:block">
                  {t("Publishing Queues")}
                </h2>
                {missingLinkedQueue && (
                  <Alert role="alert" className="mb-2 text-xs">
                    {t(
                      "That linked Queue is no longer available. Showing the first Queue instead.",
                    )}
                  </Alert>
                )}
                {selected && (
                  <div className="flex min-w-0 items-center gap-2 lg:hidden">
                    <Select
                      value={selected.id}
                      onValueChange={(queueId) => updateUrlCalendar({ queueId })}
                    >
                      <SelectTrigger className="min-w-0 flex-1" aria-label={t("Choose a Queue")}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {queues.map((queue) => (
                          <SelectItem key={queue.id} value={queue.id}>
                            {overview
                              ? `${queue.name} · ${profileName(queue.brand_profile_id)}`
                              : queue.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {canManageConfiguration && (
                      <QueueActions queue={selected} onEdit={editQueue} onDelete={deleteQueue} />
                    )}
                  </div>
                )}
                <div ref={queueListRef} className="relative hidden space-y-1 lg:block">
                  <SidebarGlideHighlight containerRef={queueListRef} snapThreshold={12} />
                  {groups.map((group) => (
                    <div
                      key={group.brandProfileId}
                      role={overview ? "group" : undefined}
                      aria-label={overview ? profileName(group.brandProfileId) : undefined}
                      className="space-y-1"
                    >
                      {overview && (
                        <p className="flex items-center gap-2 px-2 pt-2 text-xs font-medium text-ink-2">
                          <ProfileFace
                            name={profileName(group.brandProfileId)}
                            className="size-4"
                          />
                          {profileName(group.brandProfileId)}
                        </p>
                      )}
                      {group.queues.map((queue) => (
                        <div key={queue.id} className="relative flex min-w-0 items-center gap-1">
                          <Button
                            variant={selected?.id === queue.id ? "secondary" : "ghost"}
                            data-sidebar-item=""
                            aria-label={queue.name}
                            aria-pressed={selected?.id === queue.id}
                            onClick={() => updateUrlCalendar({ queueId: queue.id })}
                            className={cn(
                              "relative z-10 h-auto min-h-11 min-w-0 flex-1 justify-start gap-2.5 px-2 py-2 text-left font-normal",
                              selected?.id === queue.id
                                ? "hover:bg-secondary"
                                : "hover:bg-transparent",
                            )}
                          >
                            <CalendarClock className="size-4 shrink-0 text-ink-3" />
                            <span className="min-w-0 space-y-0.5">
                              <span className="block truncate text-(length:--font-size-control) font-medium">
                                {queue.name}
                              </span>
                              <span className="block truncate text-(length:--font-size-micro) text-ink-3">
                                {queue.timezone}
                              </span>
                            </span>
                          </Button>
                          {canManageConfiguration && (
                            <QueueActions queue={queue} onEdit={editQueue} onDelete={deleteQueue} />
                          )}
                        </div>
                      ))}
                      {group.truncated && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setSelectedBrandProfileId(group.brandProfileId)}
                        >
                          {t("Load more Queues")}
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
                {!overview && plans.hasNextPage && (
                  <Button
                    variant="outline"
                    disabled={plans.isFetchingNextPage}
                    onClick={() => {
                      void plans.fetchNextPage();
                    }}
                  >
                    {t("Load more Queues")}
                  </Button>
                )}
              </section>
              {selected && (
                <QueueCalendar
                  key={`${selected.id}:${selected.timezone}`}
                  queue={selected}
                  anchor={calendarAnchor}
                  period={calendarPeriod}
                  onCalendarChange={changeCalendar}
                  onRemove={(post) => {
                    if (!selected) return;
                    setConfirmation({ kind: "remove", queue: selected, post });
                    setActionError(null);
                    setConfirmOpen(true);
                  }}
                />
              )}
            </div>
          )}
        </div>
      </div>
      {editor && (
        <QueueEditor
          key={editor.key}
          queue={editor.queue}
          brandProfileId={editor.brandProfileId}
          onSaved={() => setEditorOpen(false)}
          open={editorOpen}
          onOpenChange={setEditorOpen}
        />
      )}
      <CenterAlertDialog
        open={confirmOpen}
        onOpenChange={(open) => {
          if (!busy) setConfirmOpen(open);
        }}
      >
        <CenterAlertDialogContent>
          <CenterAlertDialogHeader>
            <CenterAlertDialogTitle>
              {confirmation?.kind === "remove" ? t("Remove from Queue?") : t("Delete Queue?")}
            </CenterAlertDialogTitle>
            <CenterAlertDialogDescription>
              {confirmation?.kind === "remove"
                ? t(
                    "This cancels unclaimed pending Channel delivery and releases its slot. Post text, Assets and settings remain; other reservations do not move.",
                  )
                : t(
                    "Only a Queue with no unresolved Posts can be deleted. Historical membership and Platform outcomes remain unchanged.",
                  )}
            </CenterAlertDialogDescription>
          </CenterAlertDialogHeader>
          {actionError && (
            <Alert variant="destructive" role="alert">
              {actionError}
            </Alert>
          )}
          <CenterAlertDialogFooter>
            <CenterAlertDialogCancel disabled={busy}>{t("Cancel")}</CenterAlertDialogCancel>
            <CenterAlertDialogAction
              disabled={busy}
              onClick={(event) => {
                event.preventDefault();
                void confirm();
              }}
            >
              {busy ? t("Working…") : t("Confirm")}
            </CenterAlertDialogAction>
          </CenterAlertDialogFooter>
        </CenterAlertDialogContent>
      </CenterAlertDialog>
    </WorkspaceSurface>
  );
}
