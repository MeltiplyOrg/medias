// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";

import { useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vite-plus/test";

import { DeviceCodeSlots } from "./device-code-slots";

function Harness() {
  const [value, setValue] = useState("");
  return <DeviceCodeSlots value={value} onChange={setValue} />;
}

const slot = (position: number) => screen.getByLabelText(`User code character ${position} of 6`);

describe("DeviceCodeSlots", () => {
  afterEach(cleanup);

  it("moves to the next box as each character is typed", () => {
    render(<Harness />);
    slot(1).focus();
    for (const [index, character] of [..."PRV23"].entries()) {
      fireEvent.change(document.activeElement ?? slot(1), { target: { value: character } });
      expect(slot(index + 2)).toHaveFocus();
    }
  });

  it("lands on the last box after a paste", () => {
    render(<Harness />);
    slot(1).focus();
    fireEvent.paste(slot(1), { clipboardData: { getData: () => "PRV234" } });
    expect(slot(6)).toHaveFocus();
    expect(slot(6)).toHaveValue("4");
  });
});
