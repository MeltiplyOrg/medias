import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Clock } from "lucide-react";
import { Button } from "@medias/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@medias/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@medias/ui/select";
import { TimeInput } from "@medias/ui/time-input";
import { useI18n } from "@/lib/i18n";

const HOURS = Array.from({ length: 24 }, (_, value) => String(value).padStart(2, "0"));
const MINUTES = Array.from({ length: 60 }, (_, value) => String(value).padStart(2, "0"));

function useUnchangedWhilePressed<Value>(value: Value): Value {
  const [shown, setShown] = useState(value);
  const latest = useRef(value);
  const pressed = useRef(false);

  useLayoutEffect(() => {
    latest.current = value;
    if (!pressed.current) setShown(value);
  }, [value]);

  useEffect(() => {
    let timer: number | undefined;
    const press = () => {
      pressed.current = true;
    };
    const release = () => {
      pressed.current = false;
      timer = window.setTimeout(() => setShown(latest.current), 0);
    };
    window.addEventListener("pointerdown", press, true);
    window.addEventListener("pointerup", release, true);
    window.addEventListener("pointercancel", release, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pointerdown", press, true);
      window.removeEventListener("pointerup", release, true);
      window.removeEventListener("pointercancel", release, true);
    };
  }, []);

  return shown;
}

export function TimeOfDayField({
  value: time,
  onChange,
  label,
  disabled = false,
  required = false,
  onEditingChange,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  disabled?: boolean;
  required?: boolean;
  onEditingChange?: (editing: boolean) => void;
}) {
  const { t, language } = useI18n();
  const id = useId();
  const labelId = `${id}-label`;
  const feedbackId = `${id}-feedback`;
  const timeInputRef = useRef<HTMLDivElement>(null);
  const typedDigitsRef = useRef<{ type: string; digits: string } | null>(null);
  const rejectedRef = useRef(false);
  const [timeOpen, setTimeOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [rejected, setRejectedState] = useState(false);
  const onEditingChangeRef = useRef(onEditingChange);

  useEffect(() => {
    onEditingChangeRef.current = onEditingChange;
  }, [onEditingChange]);

  const setRejected = useCallback((next: boolean) => {
    rejectedRef.current = next;
    setRejectedState(next);
  }, []);

  const markEditing = useCallback((next: boolean) => {
    setEditing(next);
    onEditingChangeRef.current?.(next);
  }, []);

  function commit(next: string) {
    setRejected(false);
    markEditing(false);
    onChange(next.slice(0, 5));
  }

  useEffect(() => {
    const root = timeInputRef.current;
    if (!root) return;
    const segmentType = (target: EventTarget | null) =>
      target instanceof HTMLInputElement ? target.dataset.type : undefined;
    const resetTypedDigits = (event: Event) => {
      if (segmentType(event.target)) typedDigitsRef.current = null;
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (!segmentType(event.target)) return;
      if (!/^\d$/.test(event.key)) typedDigitsRef.current = null;
      if (event.key === "Backspace" || event.key === "Delete") {
        markEditing(true);
      }
    };
    const onBeforeInput = (event: InputEvent) => {
      const type = segmentType(event.target);
      if ((type !== "hour" && type !== "minute") || !event.data) return;
      if (
        !event.inputType.startsWith("insert") ||
        event.inputType === "insertFromPaste" ||
        event.inputType === "insertFromDrop"
      )
        return;
      if (!/^\d+$/.test(event.data)) return;
      const maximum = type === "hour" ? 23 : 59;
      let digits = typedDigitsRef.current?.type === type ? typedDigitsRef.current.digits : "";
      for (const digit of event.data) {
        const candidate = digits + digit;
        if (candidate.length > 2 || Number(candidate) > maximum) {
          event.preventDefault();
          const pendingDigit = digits.length === 1 && Number(digits) * 10 <= maximum;
          typedDigitsRef.current = pendingDigit ? { type, digits } : null;
          setRejected(true);
          markEditing(true);
          return;
        }
        digits = candidate;
      }
      const complete = digits.length === 2 || Number(digits) * 10 > maximum;
      typedDigitsRef.current = { type, digits };
      if (complete) {
        setRejected(false);
        markEditing(false);
      } else {
        markEditing(true);
      }
    };
    const visibleTimeComplete = () => {
      const hour = root.querySelector<HTMLInputElement>('[data-type="hour"]')?.value ?? "";
      const minute = root.querySelector<HTMLInputElement>('[data-type="minute"]')?.value ?? "";
      return /^(?:[01]\d|2[0-3])$/.test(hour) && /^[0-5]\d$/.test(minute);
    };
    let focusTimer: number | undefined;
    const onFocusOut = (event: FocusEvent) => {
      if (!segmentType(event.target)) return;
      typedDigitsRef.current = null;
      window.clearTimeout(focusTimer);
      focusTimer = window.setTimeout(() => {
        if (typedDigitsRef.current !== null) return;
        if (rejectedRef.current) {
          markEditing(true);
        } else {
          markEditing(!visibleTimeComplete());
        }
      }, 0);
    };
    root.addEventListener("focusin", resetTypedDigits, true);
    root.addEventListener("focusout", onFocusOut, true);
    root.addEventListener("keydown", onKeyDown, true);
    root.addEventListener("beforeinput", onBeforeInput, true);
    return () => {
      window.clearTimeout(focusTimer);
      root.removeEventListener("focusin", resetTypedDigits, true);
      root.removeEventListener("focusout", onFocusOut, true);
      root.removeEventListener("keydown", onKeyDown, true);
      root.removeEventListener("beforeinput", onBeforeInput, true);
    };
  }, [markEditing, setRejected]);

  const feedback = useUnchangedWhilePressed(
    rejected
      ? t("Use a time from 00:00 to 23:59.")
      : editing
        ? t("Finish entering the time before saving.")
        : null,
  );

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <span
        id={labelId}
        className="text-(length:--font-size-micro) font-medium text-ink-3"
        onClick={() => {
          if (!disabled) {
            timeInputRef.current?.querySelector<HTMLElement>('[data-type="hour"]')?.focus();
          }
        }}
      >
        {label}
      </span>
      <div className="relative">
        <TimeInput
          ref={timeInputRef}
          aria-labelledby={labelId}
          value={time}
          hourCycle={24}
          granularity="minute"
          locale={language}
          disabled={disabled}
          required={required}
          className="pr-8 pointer-coarse:pr-11"
          aria-describedby={feedback ? feedbackId : undefined}
          aria-invalid={rejected || undefined}
          onValueChange={(next) => {
            if (next) commit(next);
            else markEditing(true);
          }}
          onClick={(event) => {
            if (
              !disabled &&
              event.target instanceof Element &&
              !event.target.closest('[role="spinbutton"]')
            ) {
              event.preventDefault();
              event.currentTarget.querySelector<HTMLElement>('[data-type="hour"]')?.focus();
            }
          }}
        />
        <Popover open={timeOpen} onOpenChange={setTimeOpen}>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              disabled={disabled}
              aria-label={t("Choose time")}
              className="absolute right-0.5 top-1/2 size-6 -translate-y-1/2 pointer-coarse:right-0"
            >
              <Clock className="size-3.5 text-ink-3" aria-hidden="true" />
            </Button>
          </PopoverTrigger>
          <PopoverContent
            align="end"
            aria-label={t("Choose time")}
            className="z-50 w-56 max-w-[calc(100vw-2rem)] p-3"
          >
            <p className="mb-3 text-(length:--font-size-ui) font-medium text-ink">
              {t("Time (24-hour)")}
            </p>
            <div className="grid grid-cols-2 gap-3">
              <div className="flex min-w-0 flex-col gap-1.5">
                <label
                  htmlFor={`${id}-hour`}
                  className="text-(length:--font-size-micro) text-ink-3"
                >
                  {t("Hour")}
                </label>
                <Select
                  disabled={disabled}
                  value={time.slice(0, 2)}
                  onValueChange={(hour) => commit(`${hour}:${time.slice(3, 5)}`)}
                >
                  <SelectTrigger id={`${id}-hour`} aria-label={t("Hour")} className="tabular-nums">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="max-h-60">
                    {HOURS.map((hour) => (
                      <SelectItem key={hour} value={hour}>
                        {hour}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex min-w-0 flex-col gap-1.5">
                <label
                  htmlFor={`${id}-minute`}
                  className="text-(length:--font-size-micro) text-ink-3"
                >
                  {t("Minute")}
                </label>
                <Select
                  disabled={disabled}
                  value={time.slice(3, 5)}
                  onValueChange={(minute) => commit(`${time.slice(0, 2)}:${minute}`)}
                >
                  <SelectTrigger
                    id={`${id}-minute`}
                    aria-label={t("Minute")}
                    className="tabular-nums"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="max-h-60">
                    {MINUTES.map((minute) => (
                      <SelectItem key={minute} value={minute}>
                        {minute}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <Button
              type="button"
              variant="outline"
              className="mt-3 w-full"
              onClick={() => setTimeOpen(false)}
            >
              {t("Done")}
            </Button>
          </PopoverContent>
        </Popover>
      </div>
      {feedback && (
        <p id={feedbackId} role="alert" className="text-xs text-red">
          {feedback}
        </p>
      )}
    </div>
  );
}
