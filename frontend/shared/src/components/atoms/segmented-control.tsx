import { useRef, type KeyboardEvent, type ReactNode } from "react";
import { SlidingHighlight } from "../primitives/sliding-highlight";
import {
  SEGMENTED_INDICATOR,
  SEGMENTED_ISLAND,
  SEGMENTED_ITEM,
  SEGMENTED_SELECTED,
  SEGMENTED_TRACK,
  SEGMENTED_WRAP,
} from "../primitives/segmented-chrome";
import { cn } from "@medias/ui/utils";

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  label,
  renderOption,
  fill = false,
  wrap = false,
  tone = "surface",
  className,
}: {
  options: readonly T[];
  value: T;
  onChange: (value: T, control: HTMLButtonElement) => void;
  label: string;
  renderOption?: (value: T) => ReactNode;
  fill?: boolean;
  wrap?: boolean;
  tone?: "surface" | "island";
  className?: string;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const selectedIndex = options.indexOf(value);
  const tabStopIndex = selectedIndex === -1 ? 0 : selectedIndex;

  const selectAt = (index: number) => {
    const next = options[index];
    const control = trackRef.current?.querySelectorAll<HTMLButtonElement>('[role="radio"]')[index];
    if (next === undefined || !control) return;
    onChange(next, control);
    control.focus();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (options.length === 0) return;
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const currentIndex = options.indexOf(value);
    const fromIndex = currentIndex === -1 ? tabStopIndex : currentIndex;
    let nextIndex: number;
    switch (event.key) {
      case "ArrowRight":
      case "ArrowDown":
        nextIndex = (fromIndex + 1) % options.length;
        break;
      case "ArrowLeft":
      case "ArrowUp":
        nextIndex = (fromIndex - 1 + options.length) % options.length;
        break;
      case "Home":
        nextIndex = 0;
        break;
      case "End":
        nextIndex = options.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    selectAt(nextIndex);
  };

  return (
    <div
      ref={trackRef}
      role="radiogroup"
      aria-label={label}
      aria-orientation="horizontal"
      onKeyDown={handleKeyDown}
      className={cn(
        SEGMENTED_TRACK,
        wrap && SEGMENTED_WRAP,
        tone === "island" && SEGMENTED_ISLAND.track,
        className,
      )}
    >
      <SlidingHighlight
        containerRef={trackRef}
        itemSelector='[role="radio"]'
        activeSelector='[role="radio"][aria-checked="true"]'
        axis={wrap ? "both" : "x"}
        className={cn(
          SEGMENTED_INDICATOR,
          wrap && "inset-y-auto",
          tone === "island" && SEGMENTED_ISLAND.indicator,
        )}
      />
      {options.map((option, index) => {
        const selected = value === option;
        return (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={index === tabStopIndex ? 0 : -1}
            onClick={(event) => onChange(option, event.currentTarget)}
            className={cn(
              SEGMENTED_ITEM,
              fill && "grow justify-center",
              tone === "island" && SEGMENTED_ISLAND.item,
              selected && SEGMENTED_SELECTED,
              selected && tone === "island" && SEGMENTED_ISLAND.selected,
            )}
          >
            {renderOption ? renderOption(option) : option}
          </button>
        );
      })}
    </div>
  );
}
