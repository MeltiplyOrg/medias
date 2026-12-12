export {};

declare global {
  var __UI_SDK_STRICT__: boolean | undefined;
}

if (typeof window !== "undefined") {
  globalThis.__UI_SDK_STRICT__ = true;

  HTMLElement.prototype.showPopover = function showPopover() {};
  HTMLElement.prototype.hidePopover = function hidePopover() {};
  Element.prototype.getAnimations = () => [];
  Element.prototype.scrollIntoView = function scrollIntoView() {};

  // jsdom has no Web Animations implementation; emulate only animation lifecycle timing.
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
      const event = Object.assign(new Event("finish"), {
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
      this.rejectFinished(new DOMException("The animation was cancelled.", "AbortError"));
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
  document.elementFromPoint = () => null;
  document.elementsFromPoint = () => [];

  globalThis.ResizeObserver ??= class ResizeObserverStub {
    observe() {}
    unobserve() {}
    disconnect() {}
  };

  const popoverStyle = document.createElement("style");
  popoverStyle.textContent = "[popover]:not([hidden]) { display: block !important }";
  document.head.append(popoverStyle);
}
