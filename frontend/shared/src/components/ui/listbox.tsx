import * as React from "react";
import {
  Listbox as ListboxPrimitive,
  ListboxItem as ListboxItemPrimitive,
  ListboxItemIndicator as ListboxItemIndicatorPrimitive,
} from "@ui-sdk/react/listbox";
import { Check } from "lucide-react";
import { cn } from "@medias/ui/utils";
import { SlidingHighlight } from "../primitives/sliding-highlight";

type ListboxPrimitiveProps = React.ComponentPropsWithoutRef<typeof ListboxPrimitive<string, false>>;

export interface ListboxProps extends Omit<
  ListboxPrimitiveProps,
  "className" | "children" | "multiple" | "value" | "defaultValue" | "onValueChange"
> {
  className?: string;
  children?: React.ReactNode;
  value?: string | null;
  defaultValue?: string | null;
  onValueChange?: (value: string | null) => void;
}

export const Listbox = React.forwardRef<HTMLDivElement, ListboxProps>(
  ({ className, value, defaultValue, onValueChange, ...props }, ref) => (
    <ListboxPrimitive<string, false>
      ref={ref}
      value={value}
      defaultValue={defaultValue}
      className={cn("outline-none", className)}
      onValueChange={onValueChange ? (next) => onValueChange(next) : undefined}
      {...props}
    />
  ),
);
Listbox.displayName = "Listbox";

type ListboxItemPrimitiveProps = React.ComponentPropsWithoutRef<
  typeof ListboxItemPrimitive<string>
>;

export interface ListboxItemProps extends Omit<
  ListboxItemPrimitiveProps,
  "className" | "children"
> {
  className?: string;
  children?: React.ReactNode;
}

export const ListboxItem = React.forwardRef<HTMLDivElement, ListboxItemProps>(
  ({ className, ...props }, ref) => (
    <ListboxItemPrimitive
      ref={ref}
      data-menu-item=""
      className={cn("cursor-default pr-8", className)}
      {...props}
    />
  ),
);
ListboxItem.displayName = "ListboxItem";

type ListboxItemIndicatorPrimitiveProps = React.ComponentPropsWithoutRef<
  typeof ListboxItemIndicatorPrimitive
>;

export interface ListboxItemIndicatorProps extends Omit<
  ListboxItemIndicatorPrimitiveProps,
  "className" | "children"
> {
  className?: string;
  children?: React.ReactNode;
}

export const ListboxItemIndicator = React.forwardRef<HTMLSpanElement, ListboxItemIndicatorProps>(
  ({ className, ...props }, ref) => (
    <ListboxItemIndicatorPrimitive
      ref={ref}
      data-menu-indicator=""
      className={className}
      {...props}
    />
  ),
);
ListboxItemIndicator.displayName = "ListboxItemIndicator";

export function ChoiceList<Value extends string>({
  label,
  value,
  options,
  onSelect,
}: {
  label: string;
  value: Value;
  options: readonly { value: Value; label: string; icon: React.ReactNode }[];
  onSelect: (value: Value) => void;
}) {
  const containerRef = React.useRef<HTMLDivElement>(null);
  return (
    <div ref={containerRef} className="relative min-w-36 p-1">
      <SlidingHighlight
        containerRef={containerRef}
        itemSelector="[data-menu-item]"
        deferUntilInteraction
      />
      <Listbox
        aria-label={label}
        activation="manual"
        deselectable
        value={value}
        onValueChange={(next) =>
          onSelect(options.find((option) => option.value === next)?.value ?? value)
        }
      >
        {options.map((option) => (
          <ListboxItem
            key={option.value}
            value={option.value}
            label={option.label}
            className="focus-visible:bg-hover"
          >
            {option.icon}
            {option.label}
            <ListboxItemIndicator>
              <Check className="size-4" aria-hidden="true" />
            </ListboxItemIndicator>
          </ListboxItem>
        ))}
      </Listbox>
    </div>
  );
}
