declare global {
  var __UI_SDK_STRICT__: boolean | undefined;
}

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
  Element.prototype.checkVisibility = () => true;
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
