import { useEffect, useRef, useState, type RefObject } from "react";
import { Pause, Play } from "lucide-react";
import { Button } from "@medias/ui/button";
import { SegmentedControl } from "@medias/ui/segmented-control";
import { useReducedMotionPreference } from "@medias/ui/use-reduced-motion";
import type { ClipChapter } from "../lib/landing-media";

export interface LandingClipProps {
  label: string;
  mp4: string;
  webm: string;
  poster: string;
  width: number;
  height: number;
  chapters?: readonly ClipChapter[];
}

function useAutoplayInView(
  video: RefObject<HTMLVideoElement | null>,
  held: boolean,
  onBlocked: (paused: boolean) => void,
) {
  useEffect(() => {
    const node = video.current;
    if (!node) return undefined;
    if (held) {
      node.pause();
      return undefined;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) void node.play().catch(() => onBlocked(true));
        else node.pause();
      },
      { threshold: 0.35 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [video, held, onBlocked]);
}

export function LandingClip({
  label,
  mp4,
  webm,
  poster,
  width,
  height,
  chapters,
}: LandingClipProps) {
  const video = useRef<HTMLVideoElement>(null);
  const reduced = useReducedMotionPreference();
  const [paused, setPaused] = useState<boolean | null>(null);
  const [chapter, setChapter] = useState(chapters?.[0]?.label ?? "");
  const held = paused ?? reduced;

  useAutoplayInView(video, held, setPaused);

  const follow = () => {
    const time = video.current?.currentTime ?? 0;
    const current = chapters?.findLast(({ start }) => time >= start);
    if (current) setChapter(current.label);
  };

  const seek = (next: string) => {
    const target = chapters?.find((entry) => entry.label === next);
    if (!target || !video.current) return;
    video.current.currentTime = target.start;
    setChapter(next);
    setPaused(false);
  };

  return (
    <div className="clip">
      <div className="clip-frame">
        <video
          ref={video}
          aria-label={label}
          muted
          loop
          playsInline
          preload="none"
          poster={poster}
          width={width}
          height={height}
          onTimeUpdate={chapters ? follow : undefined}
        >
          <source src={mp4} type="video/mp4" />
          <source src={webm} type="video/webm" />
        </video>
        <Button
          variant="island"
          size="icon"
          className="clip-toggle"
          aria-label={held ? `Play: ${label}` : `Pause: ${label}`}
          onClick={() => setPaused(!held)}
        >
          {held ? <Play aria-hidden="true" /> : <Pause aria-hidden="true" />}
        </Button>
      </div>
      {chapters && (
        <div className="clip-chapters">
          <SegmentedControl
            label="Walkthrough chapters"
            options={chapters.map((entry) => entry.label)}
            value={chapter}
            onChange={seek}
          />
        </div>
      )}
    </div>
  );
}
