import { useEffect, useState } from "react";

const SPLIT_MIN_WIDTH = 1024;
const STACK_MIN_WIDTH = 640;
const STACK_MIN_HEIGHT = 896;

type Viewport = Pick<
  Window,
  "innerWidth" | "innerHeight" | "addEventListener" | "removeEventListener"
>;

function measureStageRoom({ innerWidth, innerHeight }: Viewport): boolean {
  return (
    innerWidth >= SPLIT_MIN_WIDTH ||
    (innerWidth >= STACK_MIN_WIDTH && innerHeight >= STACK_MIN_HEIGHT)
  );
}

export function useStageRoom(viewport: Viewport = window): boolean {
  const [room, setRoom] = useState(() => measureStageRoom(viewport));
  useEffect(() => {
    let width = viewport.innerWidth;
    const update = () => {
      if (viewport.innerWidth === width) return;
      width = viewport.innerWidth;
      setRoom(measureStageRoom(viewport));
    };
    viewport.addEventListener("resize", update);
    return () => viewport.removeEventListener("resize", update);
  }, [viewport]);
  return room;
}
