import { describe, expect, it } from "vite-plus/test";

import { runtimeStatusDetailFrom } from "./runtime-events";

describe("runtimeStatusDetailFrom", () => {
  it("accepts a valid runtime status detail", () => {
    const detail = { kind: "offline", message: "Offline", requestId: "req_1" };
    expect(runtimeStatusDetailFrom(new CustomEvent("meltiply:runtime-status", { detail }))).toEqual(
      detail,
    );
  });

  it.each([
    ["an unknown kind", { kind: "unknown", message: "Offline" }],
    ["a non-string message", { kind: "offline", message: 3 }],
    ["an invalid request id", { kind: "offline", message: "Offline", requestId: 3 }],
  ])("rejects %s", (_example, detail) => {
    expect(
      runtimeStatusDetailFrom(new CustomEvent("meltiply:runtime-status", { detail })),
    ).toBeNull();
  });

  it("rejects non-custom events", () => {
    expect(runtimeStatusDetailFrom(new Event("meltiply:runtime-status"))).toBeNull();
  });
});
