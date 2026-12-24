import { useEffect, useRef } from "react";
import { Plus } from "lucide-react";
import { Button } from "@medias/ui/button";
import { MorphHeight } from "@medias/ui/morph-height";
import { useReducedMotionPreference } from "@medias/ui/use-reduced-motion";
import { TimeOfDayField } from "@/components/posts/time-of-day-field";
import { useI18n } from "@/lib/i18n";
import { everyDay, freeSlot, type SlotDraft } from "./queue-slot-draft";
import { WEEK_ORDER, weekdayNames } from "./queue-weekdays";

interface WeekEditorProps {
  slots: readonly SlotDraft[];
  onSlotsChange: (slots: SlotDraft[]) => void;
  selectedKey: string | null;
  onSelect: (key: string | null) => void;
  onEditingChange: (editing: boolean) => void;
  disabled: boolean;
}

const REVEAL_DELAY_MS = 300;

function useRevealed() {
  const ref = useRef<HTMLDivElement>(null);
  const reducedMotion = useReducedMotionPreference();
  useEffect(() => {
    const timer = window.setTimeout(
      () =>
        ref.current?.scrollIntoView?.({
          block: "nearest",
          behavior: reducedMotion ? "auto" : "smooth",
        }),
      REVEAL_DELAY_MS,
    );
    return () => window.clearTimeout(timer);
  }, [reducedMotion]);
  return ref;
}

function SelectedSlot({
  slot,
  slots,
  onSlotsChange,
  onSelect,
  onEditingChange,
  disabled,
}: Omit<WeekEditorProps, "selectedKey"> & { slot: SlotDraft }) {
  const { t, language } = useI18n();
  const day = weekdayNames(language, "long")[slot.weekday];
  const reveal = useRevealed();
  return (
    <div ref={reveal} className="flex flex-wrap items-end gap-2 py-2 pr-0.5 pl-11">
      <div className="min-w-36 flex-1">
        <TimeOfDayField
          label={t("Time on {day}", { day })}
          value={slot.time}
          disabled={disabled}
          required
          onChange={(time) =>
            onSlotsChange(
              slots.map((entry) => (entry.key === slot.key ? { ...entry, time } : entry)),
            )
          }
          onEditingChange={onEditingChange}
        />
      </div>
      <Button
        type="button"
        variant="ghost"
        onClick={() => onSlotsChange(everyDay(slots, slot.time))}
      >
        {t("Every day")}
      </Button>
      <Button
        type="button"
        variant="danger"
        disabled={slots.length === 1}
        onClick={() => {
          onSelect(null);
          onSlotsChange(slots.filter((entry) => entry.key !== slot.key));
        }}
      >
        {t("Remove slot")}
      </Button>
    </div>
  );
}

function DayRow({ weekday, ...props }: WeekEditorProps & { weekday: number }) {
  const { slots, selectedKey, onSelect, onSlotsChange } = props;
  const { t, language } = useI18n();
  const day = weekdayNames(language, "long")[weekday];
  const own = slots
    .filter((entry) => entry.weekday === weekday)
    .sort((a, b) => a.time.localeCompare(b.time));
  const added = freeSlot(slots, weekday);
  const selected = own.find((entry) => entry.key === selectedKey);
  return (
    <li className="min-w-0 py-1">
      <div className="flex min-w-0 items-start gap-2">
        <span
          aria-hidden="true"
          className="w-9 shrink-0 pt-1.5 text-xs font-medium text-ink-3 pointer-coarse:pt-3.5"
        >
          {weekdayNames(language, "short")[weekday]}
        </span>
        <div role="group" aria-label={day} className="flex min-w-0 flex-1 flex-wrap gap-1">
          {own.map((entry) => (
            <Button
              key={entry.key}
              type="button"
              size="sm"
              variant={entry.key === selectedKey ? "default" : "secondary"}
              aria-pressed={entry.key === selectedKey}
              className="tabular-nums transition duration-300 motion-safe:starting:scale-50 starting:opacity-0"
              onClick={() => onSelect(entry.key === selectedKey ? null : entry.key)}
            >
              {entry.time}
            </Button>
          ))}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-7 text-ink-3 pointer-coarse:size-11"
            aria-label={t("Add slot on {day}", { day })}
            disabled={added === null}
            onClick={() => {
              if (!added) return;
              onSlotsChange([...slots, added]);
              onSelect(added.key);
            }}
          >
            <Plus className="size-3.5" />
          </Button>
        </div>
      </div>
      <MorphHeight>
        {selected && <SelectedSlot key={selected.key} {...props} slot={selected} />}
      </MorphHeight>
    </li>
  );
}

export function QueueWeekEditor(props: WeekEditorProps) {
  const { t } = useI18n();
  return (
    <ul role="group" aria-label={t("Weekly slots")}>
      {WEEK_ORDER.map((weekday) => (
        <DayRow key={weekday} {...props} weekday={weekday} />
      ))}
    </ul>
  );
}
