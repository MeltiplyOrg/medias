import * as React from "react";
import { Toolbar as ToolbarRoot, ToolbarButton as ToolbarButtonRoot } from "@ui-sdk/react/toolbar";

export function Toolbar(props: React.ComponentProps<typeof ToolbarRoot>): React.ReactElement {
  return <ToolbarRoot {...props} />;
}

export function ToolbarButton(
  props: React.ComponentProps<typeof ToolbarButtonRoot>,
): React.ReactElement {
  return <ToolbarButtonRoot {...props} />;
}
