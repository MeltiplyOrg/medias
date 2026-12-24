import * as React from "react";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandGroupLabel,
  CommandInput,
  CommandItem,
  CommandItemIcon,
  CommandItemText,
  CommandList,
  type CommandProps,
} from "@ui-sdk/react/command";
import { CornerDownLeft, Search } from "lucide-react";
import { domAnimation, LazyMotion, m } from "motion/react";
import { cn } from "@medias/ui/utils";
import { SlidingHighlight } from "../primitives/sliding-highlight";
import { useReducedMotionPreference } from "../primitives/use-reduced-motion";

const RESIZE_SPRING = { type: "spring", stiffness: 420, damping: 36 } as const;
const INSTANT = { duration: 0 } as const;

export function CommandMenu({ className, ...props }: CommandProps & { className?: string }) {
  return (
    <Command
      filter="contains"
      autoHighlight
      loop
      className={cn("flex min-h-0 flex-col gap-2", className)}
      {...props}
    />
  );
}

export function CommandMenuField({
  label,
  placeholder,
  children,
}: {
  label: string;
  placeholder: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex shrink-0 items-center gap-3 border-b border-line-soft py-1 pr-1 pl-3">
      <Search className="size-4 shrink-0 text-ink-3" aria-hidden="true" />
      <CommandInput
        aria-label={label}
        placeholder={placeholder}
        className="h-11 min-w-0 flex-1 bg-transparent text-(length:--font-size-field) text-ink outline-none placeholder:text-ink-3 pointer-coarse:text-base"
      />
      {children}
    </div>
  );
}

function useContentHeight() {
  const [height, setHeight] = React.useState<number>();
  const observerRef = React.useRef<ResizeObserver | null>(null);
  const contentRef = React.useCallback((node: HTMLDivElement | null) => {
    observerRef.current?.disconnect();
    observerRef.current = null;
    if (!node || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => setHeight(node.offsetHeight || undefined));
    observer.observe(node);
    observerRef.current = observer;
  }, []);
  return { contentRef, height };
}

export function CommandMenuBody({
  label,
  empty,
  children,
}: {
  label: string;
  empty: string;
  children: React.ReactNode;
}) {
  const reducedMotion = useReducedMotionPreference();
  const { contentRef, height } = useContentHeight();
  const rowsRef = React.useRef<HTMLDivElement>(null);
  return (
    <div className="min-h-0 overflow-y-auto overscroll-contain" data-lenis-prevent="">
      <LazyMotion features={domAnimation} strict>
        <m.div
          className="overflow-hidden"
          initial={false}
          animate={{ height: height ?? "auto" }}
          transition={reducedMotion ? INSTANT : RESIZE_SPRING}
        >
          <div ref={contentRef}>
            <CommandEmpty className="px-3 py-10 text-center text-(length:--font-size-ui) text-ink-2 empty:hidden">
              {empty}
            </CommandEmpty>
            <div ref={rowsRef} className="relative">
              <SlidingHighlight
                containerRef={rowsRef}
                itemSelector="[data-command-item]"
                activeSelector="[data-command-item][data-highlighted]"
              />
              <CommandList aria-label={label} className="relative outline-none">
                {children}
              </CommandList>
            </div>
          </div>
        </m.div>
      </LazyMotion>
    </div>
  );
}

export function CommandMenuGroup({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <CommandGroup className="pt-1">
      <CommandGroupLabel className="px-3 py-1.5 text-(length:--font-size-micro) font-medium text-ink-3">
        {label}
      </CommandGroupLabel>
      {children}
    </CommandGroup>
  );
}

export function CommandMenuItem({
  value,
  label,
  icon,
}: {
  value: string;
  label: string;
  icon: React.ReactNode;
}) {
  return (
    <CommandItem
      value={value}
      label={label}
      data-command-item=""
      className="group relative z-10 flex min-h-10 cursor-default items-center gap-3 rounded-control px-3 py-2 text-(length:--font-size-ui) text-ink-2 outline-none select-none data-highlighted:text-ink pointer-coarse:min-h-11"
    >
      <CommandItemIcon className="flex size-4 shrink-0 items-center justify-center text-ink-3 transition-[color,scale] duration-300 ease-(--ease-spring) group-data-highlighted:scale-110 group-data-highlighted:text-accent motion-reduce:transition-none">
        {icon}
      </CommandItemIcon>
      <CommandItemText className="min-w-0 flex-1 wrap-anywhere [&_mark]:bg-transparent [&_mark]:font-semibold [&_mark]:text-accent-ink">
        {label}
      </CommandItemText>
      <CornerDownLeft
        aria-hidden="true"
        className="size-3.5 shrink-0 -translate-x-1 text-ink-3 opacity-0 transition duration-300 ease-(--ease-spring) group-data-highlighted:translate-x-0 group-data-highlighted:opacity-100 pointer-coarse:hidden motion-reduce:transition-none"
      />
    </CommandItem>
  );
}
