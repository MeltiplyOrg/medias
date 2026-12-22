import { useContext, useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  DynamicIslandConfirm,
  type DynamicIslandConfirmProps,
} from "@medias/ui/dynamic-island-confirm";
import { IslandContext } from "./island-context";

export function IslandConfirm({ open, ...props }: DynamicIslandConfirmProps) {
  const island = useContext(IslandContext);
  const claim = island?.claim;

  const [owns, setOwns] = useState(open);
  if (open && !owns) setOwns(true);
  if (!open && owns && island?.mode !== "confirm") setOwns(false);

  useLayoutEffect(() => {
    if (open) return claim?.("confirm");
  }, [open, claim]);

  const slot = island?.slots.confirm;
  const confirm = (
    <DynamicIslandConfirm {...props} open={island ? owns && island.mode === "confirm" : open} />
  );
  return slot ? createPortal(confirm, slot) : confirm;
}
