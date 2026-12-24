import { useState } from "react";

export function useTravelDirection(id: string, date: string) {
  const [travel, setTravel] = useState<{ id: string; date: string; direction: 1 | -1 }>({
    id,
    date,
    direction: 1,
  });
  if (travel.id !== id) {
    setTravel({ id, date, direction: date < travel.date ? 1 : -1 });
  }
  const turn = (direction: 1 | -1) => setTravel((current) => ({ ...current, direction }));
  return [travel.direction, turn] as const;
}
