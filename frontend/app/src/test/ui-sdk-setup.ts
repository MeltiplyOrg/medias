export {};

declare global {
  var __UI_SDK_STRICT__: boolean | undefined;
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
    // SAFETY: jsdom has no Animation constructor; this defines the browser surface callers use.
    const animation = Object.create(null) as Animation;
    const duration = typeof options === "number" ? options : options?.duration;
    // SAFETY: the fake effect reports only the keyframes and timing jsdom callers inspect.
    const effect = {
      target: this,
      composite: typeof options === "object" ? (options.composite ?? "replace") : "replace",
      getKeyframes: () =>
        Array.isArray(keyframes) ? keyframes : keyframes === null ? [] : [keyframes],
      getComputedTiming: () => ({ endTime: typeof duration === "number" ? duration : 0 }),
    } as KeyframeEffect;
    const playbackEvent = (type: string) =>
      Object.assign(new Event(type), { currentTime: 0, timelineTime: 0 });
    let playState: AnimationPlayState = "finished";
    let onfinish: Animation["onfinish"] = null;
    let oncancel: Animation["oncancel"] = null;
    Object.defineProperties(animation, {
      cancel: {
        value: () => {
          if (playState === "idle") return;
          playState = "idle";
          oncancel?.call(animation, playbackEvent("cancel"));
        },
      },
      commitStyles: { value: () => {} },
      currentTime: { value: 0, writable: true },
      effect: { value: effect },
      finish: {
        value: () => {
          if (playState === "idle") return;
          playState = "finished";
          queueMicrotask(() => onfinish?.call(animation, playbackEvent("finish")));
        },
      },
      finished: { value: Promise.resolve(animation) },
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
    queueMicrotask(() => {
      if (playState === "finished") onfinish?.call(animation, playbackEvent("finish"));
    });
    return animation;
  };
  Element.prototype.scrollIntoView = function scrollIntoView() {};
  Element.prototype.checkVisibility = () => true;
  document.elementFromPoint = () => null;
  document.elementsFromPoint = () => [];
  window.matchMedia ??= (query: string): MediaQueryList => ({
    addEventListener: () => {},
    addListener: () => {},
    dispatchEvent: () => false,
    matches: false,
    media: query,
    onchange: null,
    removeEventListener: () => {},
    removeListener: () => {},
  });

  globalThis.ResizeObserver ??= class ResizeObserverStub {
    observe() {}
    unobserve() {}
    disconnect() {}
  };

  const popoverStyle = document.createElement("style");
  popoverStyle.textContent = "[popover]:not([hidden]) { display: block !important }";
  document.head.append(popoverStyle);
}
