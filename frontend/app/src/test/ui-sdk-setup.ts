import { afterEach } from "vite-plus/test";

declare global {
  var __UI_SDK_STRICT__: boolean | undefined;
}

const duplicateKeys: string[] = [];
const reportError = console.error;
console.error = (...args: unknown[]) => {
  if (String(args[0]).includes("two children with the same key")) {
    duplicateKeys.push(args.map(String).join(" "));
  }
  reportError(...args);
};
afterEach(() => {
  const found = duplicateKeys.splice(0);
  if (found.length > 0) throw new Error(found.join("\n"));
});

type AnimateOptions = number | KeyframeAnimationOptions | undefined;

function isNumericOptions(options: AnimateOptions): options is number {
  return typeof options === "number";
}

function isObjectOptions(options: AnimateOptions): options is KeyframeAnimationOptions {
  return typeof options === "object";
}

function isNumber(value: unknown): value is number {
  return typeof value === "number";
}

function keyframeList(
  keyframes: Keyframe[] | PropertyIndexedKeyframes | null,
): Keyframe[] | PropertyIndexedKeyframes[] {
  return Array.isArray(keyframes) ? keyframes : keyframes === null ? [] : [keyframes];
}

function animationEffect(
  target: Element,
  keyframes: Keyframe[] | PropertyIndexedKeyframes | null,
  options: AnimateOptions,
): KeyframeEffect {
  const duration = isNumericOptions(options)
    ? options
    : isObjectOptions(options)
      ? options.duration
      : undefined;
  return {
    target,
    composite: isObjectOptions(options) ? (options.composite ?? "replace") : "replace",
    getKeyframes: () => keyframeList(keyframes),
    getComputedTiming: () => ({ endTime: isNumber(duration) ? duration : 0 }),
  } as KeyframeEffect;
}

function createAnimation(
  target: Element,
  keyframes: Keyframe[] | PropertyIndexedKeyframes | null,
  options: AnimateOptions,
  initialState: AnimationPlayState,
  onCancelled?: (animation: Animation) => void,
): Animation {
  const effect = animationEffect(target, keyframes, options);
  const playbackEvent = (type: string) =>
    Object.assign(new Event(type), { currentTime: 0, timelineTime: 0 });
  let resolveFinished: (animation: Animation) => void = () => {};
  const finished = new Promise<Animation>((resolve) => {
    resolveFinished = resolve;
  });
  let playState = initialState;
  let onfinish: Animation["onfinish"] = null;
  let oncancel: Animation["oncancel"] = null;
  // SAFETY: jsdom has no Animation constructor; this defines the browser surface callers use.
  const animation = Object.create(null) as Animation;

  const finish = () => {
    if (playState === "idle") return;
    playState = "finished";
    resolveFinished(animation);
    queueMicrotask(() => {
      if (playState === "finished") onfinish?.call(animation, playbackEvent("finish"));
    });
  };

  Object.defineProperties(animation, {
    cancel: {
      value: () => {
        if (playState === "idle") return;
        playState = "idle";
        onCancelled?.(animation);
        oncancel?.call(animation, playbackEvent("cancel"));
      },
    },
    commitStyles: { value: () => {} },
    currentTime: { value: 0, writable: true },
    effect: { value: effect },
    finish: { value: finish },
    finished: { value: finished },
    id: { value: "", writable: true },
    oncancel: {
      get: () => oncancel,
      set: (value: Animation["oncancel"]) => {
        oncancel = value;
      },
    },
    onfinish: {
      get: () => onfinish,
      set: (value: Animation["onfinish"]) => {
        onfinish = value;
      },
    },
    pause: {
      value: () => {
        if (playState !== "idle") playState = "paused";
      },
    },
    pending: { get: () => false },
    persist: { value: () => {} },
    play: {
      value: () => {
        if (playState !== "idle") playState = "running";
      },
    },
    playbackRate: { value: 1, writable: true },
    playState: { get: () => playState },
    reverse: { value: () => {} },
    startTime: { value: 0, writable: true },
    timeline: { value: null },
    updatePlaybackRate: { value: () => {} },
  });

  if (initialState === "finished") finish();
  return animation;
}

function mediaQueryList(query: string, matches: boolean): MediaQueryList {
  return {
    addEventListener: () => {},
    addListener: () => {},
    dispatchEvent: () => false,
    matches,
    media: query,
    onchange: null,
    removeEventListener: () => {},
    removeListener: () => {},
  };
}

export function installMatchMedia(matches: boolean) {
  const original = window.matchMedia;
  window.matchMedia = (query: string) => mediaQueryList(query, matches);
  return () => {
    window.matchMedia = original;
  };
}

export function installElementWidth(width: number) {
  const original = Object.getOwnPropertyDescriptor(Element.prototype, "clientWidth");
  Object.defineProperty(Element.prototype, "clientWidth", {
    configurable: true,
    get: () => width,
  });
  return () => {
    if (original) Object.defineProperty(Element.prototype, "clientWidth", original);
  };
}

export function installElementRect(rect: DOMRect) {
  const original = HTMLElement.prototype.getBoundingClientRect;
  HTMLElement.prototype.getBoundingClientRect = () => rect;
  return () => {
    HTMLElement.prototype.getBoundingClientRect = original;
  };
}

export function installIntersectionObserver() {
  const original = window.IntersectionObserver;
  const observers = new Set<IntersectionObserverCallback>();
  window.IntersectionObserver = class implements IntersectionObserver {
    readonly root = null;
    readonly rootMargin = "0px";
    readonly scrollMargin = "0px";
    readonly thresholds = [0];
    constructor(private readonly report: IntersectionObserverCallback) {}
    observe() {
      observers.add(this.report);
    }
    unobserve() {}
    disconnect() {
      observers.delete(this.report);
    }
    takeRecords() {
      return [];
    }
  };
  return {
    scrolledIntoView(isIntersecting: boolean) {
      // SAFETY: consumers read only isIntersecting; jsdom has no layout to build a full entry from.
      const entries = [{ isIntersecting } as IntersectionObserverEntry];
      for (const report of observers) report(entries, {} as IntersectionObserver);
    },
    restore() {
      window.IntersectionObserver = original;
    },
  };
}

export function installPendingWebAnimations() {
  const originalAnimate = Element.prototype.animate;
  const originalElementAnimations = Element.prototype.getAnimations;
  const originalDocumentAnimations = Document.prototype.getAnimations;
  const originalRangeRect = Range.prototype.getBoundingClientRect;
  const originalCanvasContext = HTMLCanvasElement.prototype.getContext;
  const animations = new WeakMap<Element, Set<Animation>>();
  let calls = 0;

  Element.prototype.animate = function (
    keyframes: Keyframe[] | PropertyIndexedKeyframes | null,
    options?: number | KeyframeAnimationOptions,
  ): Animation {
    calls += 1;
    const animation = createAnimation(this, keyframes, options, "running", (cancelled) => {
      animations.get(this)?.delete(cancelled);
    });
    const owned = animations.get(this) ?? new Set<Animation>();
    owned.add(animation);
    animations.set(this, owned);
    return animation;
  };

  Element.prototype.getAnimations = function (options?: GetAnimationsOptions): Animation[] {
    const elements = options?.subtree ? [this, ...this.querySelectorAll("*")] : [this];
    return elements.flatMap((element) => Array.from(animations.get(element) ?? []));
  };

  Document.prototype.getAnimations = function (): Animation[] {
    return Array.from(this.querySelectorAll("*")).flatMap((element) =>
      Array.from(animations.get(element) ?? []),
    );
  };

  // SAFETY: jsdom only needs canvas measurement to be unavailable; it has no canvas backend.
  HTMLCanvasElement.prototype.getContext = (() =>
    null) as typeof HTMLCanvasElement.prototype.getContext;

  Range.prototype.getBoundingClientRect = function (): DOMRect {
    return new DOMRect(0, 0, 0, 0);
  };

  return {
    calls: () => calls,
    restore() {
      Element.prototype.animate = originalAnimate;
      Element.prototype.getAnimations = originalElementAnimations;
      Document.prototype.getAnimations = originalDocumentAnimations;
      Range.prototype.getBoundingClientRect = originalRangeRect;
      HTMLCanvasElement.prototype.getContext = originalCanvasContext;
    },
  };
}

if (typeof window !== "undefined") {
  globalThis.__UI_SDK_STRICT__ = true;

  HTMLElement.prototype.showPopover = function showPopover() {};
  HTMLElement.prototype.hidePopover = function hidePopover() {};
  Element.prototype.getAnimations = () => [];
  Document.prototype.getAnimations = () => [];
  // SAFETY: jsdom has no canvas backend; unavailable measurement is the faithful fallback.
  HTMLCanvasElement.prototype.getContext = (() =>
    null) as typeof HTMLCanvasElement.prototype.getContext;
  Range.prototype.getBoundingClientRect = () => new DOMRect(0, 0, 0, 0);
  Element.prototype.animate = function animate(
    keyframes: Keyframe[] | PropertyIndexedKeyframes | null,
    options?: number | KeyframeAnimationOptions,
  ): Animation {
    return createAnimation(this, keyframes, options, "finished");
  };
  Element.prototype.scrollIntoView = function scrollIntoView() {};

  // jsdom has no Web Animations implementation; emulate only animation lifecycle timing.
  const JsdomEvent = Event;
  const JsdomDOMException = DOMException;
  class JsdomAnimation extends EventTarget implements Animation {
    effect: AnimationEffect | null = null;
    id = "";
    oncancel: Animation["oncancel"] = null;
    onfinish: Animation["onfinish"] = null;
    onremove: Animation["onremove"] = null;
    readonly overallProgress: number | null = null;
    playbackRate = 1;
    playState: AnimationPlayState = "running";
    readonly pending = false;
    readonly ready: Promise<Animation>;
    readonly replaceState: AnimationReplaceState = "active";
    startTime: CSSNumberish | null = 0;
    timeline: AnimationTimeline | null = null;
    readonly finished: Promise<Animation>;
    private readonly startedAt = Date.now();
    private endTime: number | null = null;
    private timeOffset = 0;
    private readonly timer: ReturnType<typeof setTimeout> | undefined;
    private readonly resolveFinished: (animation: Animation) => void;
    private readonly rejectFinished: (reason: DOMException) => void;

    constructor(timingInput?: number | KeyframeAnimationOptions) {
      super();
      let resolveFinished: (animation: Animation) => void = () => {};
      let rejectFinished: (reason: DOMException) => void = () => {};
      this.finished = new Promise<Animation>((resolve, reject) => {
        resolveFinished = resolve;
        rejectFinished = reject;
      });
      this.finished.catch(() => {});
      this.resolveFinished = resolveFinished;
      this.rejectFinished = rejectFinished;
      this.ready = Promise.resolve(this);
      const timing = timingInput instanceof Object ? timingInput : { duration: timingInput ?? 0 };
      const duration = Number.isFinite(timing.duration) ? Number(timing.duration) : 0;
      const iterations = timing.iterations ?? 1;
      if (Number.isFinite(iterations)) {
        this.timer = setTimeout(() => this.finish(), (timing.delay ?? 0) + duration * iterations);
      }
    }

    get currentTime(): CSSNumberish | null {
      return this.endTime ?? Math.max(0, this.timeOffset + Date.now() - this.startedAt);
    }

    set currentTime(value: CSSNumberish | null) {
      const next = Number(value ?? 0);
      this.timeOffset = next - (Date.now() - this.startedAt);
      if (this.endTime !== null) this.endTime = next;
    }

    finish(): void {
      if (this.playState !== "running") return;
      clearTimeout(this.timer);
      this.playState = "finished";
      this.endTime = Number(this.currentTime);
      this.resolveFinished(this);
      const event = Object.assign(new JsdomEvent("finish"), {
        currentTime: this.endTime,
        timelineTime: this.endTime,
      });
      this.onfinish?.call(this, event);
      this.dispatchEvent(event);
    }

    cancel(): void {
      if (this.playState !== "running") return;
      clearTimeout(this.timer);
      this.playState = "idle";
      this.endTime = 0;
      this.rejectFinished(new JsdomDOMException("The animation was cancelled.", "AbortError"));
    }

    commitStyles(): void {}

    pause(): void {
      if (this.playState === "running") this.playState = "paused";
    }

    persist(): void {}

    play(): void {
      if (this.playState === "paused") this.playState = "running";
    }

    reverse(): void {}

    updatePlaybackRate(playbackRate: number): void {
      this.playbackRate = playbackRate;
    }
  }

  Element.prototype.animate = function animate(
    _frames: Keyframe[] | PropertyIndexedKeyframes | null,
    timing?: number | KeyframeAnimationOptions,
  ): Animation {
    return new JsdomAnimation(timing);
  };
  Element.prototype.checkVisibility = () => true;
  document.execCommand ??= () => true;
  URL.createObjectURL ??= () => "blob:jsdom-download";
  URL.revokeObjectURL ??= () => {};
  document.elementFromPoint = () => null;
  document.elementsFromPoint = () => [];
  window.matchMedia ??= (query: string): MediaQueryList => mediaQueryList(query, false);

  globalThis.ResizeObserver ??= class ResizeObserverStub {
    observe() {}
    unobserve() {}
    disconnect() {}
  };

  const popoverStyle = document.createElement("style");
  popoverStyle.textContent = "[popover]:not([hidden]) { display: block !important }";
  document.head.append(popoverStyle);
}
