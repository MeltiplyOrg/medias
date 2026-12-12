import { Toaster as DingToaster } from "@yusufceng1z/ding-react";
import type { ReactElement } from "react";

interface ToasterProps {
  labels?: {
    region?: string;
    dismiss?: string;
  };
  nonce?: string;
}

export function Toaster({ labels, nonce }: ToasterProps): ReactElement {
  return <DingToaster position="bottom-right" theme="system" labels={labels} nonce={nonce} />;
}
