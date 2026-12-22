// @vitest-environment jsdom

import * as React from "react";
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { Avatar, AvatarFallback, AvatarGenerated, AvatarImage } from "@medias/ui/avatar";
import { Button } from "@medias/ui/button";
import {
  CenterDialog,
  CenterDialogContent,
  CenterDialogHeader,
  CenterDialogTitle,
} from "@medias/ui/center-dialog";
import { Switch } from "@medias/ui/switch";
import { QueueTimezonePicker } from "@/components/posts/queue-timezone-picker";
import { TimeOfDayField } from "@/components/posts/time-of-day-field";
import { I18nProvider } from "@/lib/i18n";

afterEach(cleanup);

async function expectAxeClean(container: HTMLElement) {
  const result = await axe.run(container, {
    rules: { "color-contrast": { enabled: false } },
  });
  expect(result.violations).toEqual([]);
}

describe("Switch", () => {
  it("toggles on Space, ignores Enter, supports uncontrolled state, and passes axe", async () => {
    const onCheckedChange = vi.fn();
    const onSubmit = vi.fn();
    const switchRef = React.createRef<HTMLButtonElement>();

    const { container } = render(
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
        }}
      >
        <label htmlFor="digest-switch">Weekly digest</label>
        <Switch
          ref={switchRef}
          id="digest-switch"
          defaultChecked={false}
          onCheckedChange={onCheckedChange}
        />
      </form>,
    );

    const control = screen.getByRole("switch", { name: "Weekly digest" });
    expect(switchRef.current).toBe(control);
    expect(control).toHaveAttribute("aria-checked", "false");
    expect(control).toHaveAttribute("data-unchecked");
    expect(control).toHaveAttribute("data-state", "unchecked");

    control.focus();
    const enterAllowed = fireEvent.keyDown(control, { key: "Enter" });
    expect(enterAllowed).toBe(false);
    expect(control).toHaveAttribute("aria-checked", "false");
    expect(onCheckedChange).not.toHaveBeenCalled();

    const spaceDown = new KeyboardEvent("keydown", { key: " ", bubbles: true, cancelable: true });
    fireEvent(control, spaceDown);
    const spaceUp = new KeyboardEvent("keyup", { key: " ", bubbles: true, cancelable: true });
    fireEvent(control, spaceUp);
    if (!spaceDown.defaultPrevented && !spaceUp.defaultPrevented) {
      fireEvent.click(control);
    }
    expect(control).toHaveAttribute("aria-checked", "true");
    expect(control).toHaveAttribute("data-checked");
    expect(control).toHaveAttribute("data-state", "checked");
    expect(onCheckedChange).toHaveBeenLastCalledWith(true);

    await expectAxeClean(container);
  });

  it("supports controlled state and blocks interaction when disabled", async () => {
    const onCheckedChange = vi.fn();

    function ControlledHarness() {
      const [checked, setChecked] = React.useState(false);
      return (
        <div>
          <Switch
            aria-label="Notifications"
            checked={checked}
            onCheckedChange={(next) => {
              onCheckedChange(next);
              setChecked(next);
            }}
          />
          <Switch
            aria-label="Locked setting"
            checked={true}
            disabled
            onCheckedChange={onCheckedChange}
          />
        </div>
      );
    }

    const { container } = render(<ControlledHarness />);
    const controlled = screen.getByRole("switch", { name: "Notifications" });
    const locked = screen.getByRole("switch", { name: "Locked setting" });

    fireEvent.click(controlled);
    expect(controlled).toHaveAttribute("aria-checked", "true");
    expect(onCheckedChange).toHaveBeenCalledTimes(1);
    expect(onCheckedChange).toHaveBeenLastCalledWith(true);

    expect(locked).toBeDisabled();
    fireEvent.click(locked);
    fireEvent.keyDown(locked, { key: " " });
    fireEvent.keyUp(locked, { key: " " });
    expect(locked).toHaveAttribute("aria-checked", "true");
    expect(onCheckedChange).toHaveBeenCalledTimes(1);

    await expectAxeClean(container);
  });
});

describe("Avatar", () => {
  it("renders fallback before load, switches to image on load, keeps fallback on error, and passes axe", async () => {
    const rootRef = React.createRef<HTMLSpanElement>();
    const imageRef = React.createRef<HTMLImageElement>();
    const fallbackRef = React.createRef<HTMLSpanElement>();

    const { container, rerender } = render(
      <Avatar ref={rootRef}>
        <AvatarImage ref={imageRef} src="https://example.com/ada.png" alt="Ada Lovelace" />
        <AvatarFallback ref={fallbackRef}>AL</AvatarFallback>
      </Avatar>,
    );

    expect(rootRef.current).toBeInstanceOf(HTMLSpanElement);
    expect(imageRef.current).toBeInstanceOf(HTMLImageElement);
    expect(fallbackRef.current).toBeInstanceOf(HTMLSpanElement);
    expect(screen.getByText("AL")).toBeInTheDocument();
    await expectAxeClean(container);

    if (!imageRef.current) throw new Error("expected AvatarImage ref to attach");
    fireEvent.load(imageRef.current);
    await waitFor(() => expect(screen.queryByText("AL")).not.toBeInTheDocument());
    expect(screen.getByRole("img", { name: "Ada Lovelace" })).toBeVisible();
    await expectAxeClean(container);

    rerender(
      <Avatar>
        <AvatarImage src="https://example.com/broken.png" alt="Broken Avatar" />
        <AvatarFallback>BA</AvatarFallback>
      </Avatar>,
    );
    const brokenImage = container.querySelector("img");
    if (!brokenImage) throw new Error("expected img element");
    fireEvent.error(brokenImage);
    expect(await screen.findByText("BA")).toBeInTheDocument();
    await expectAxeClean(container);
  });

  it("generates a deterministic avatar image from the seed and passes axe", async () => {
    const first = render(<AvatarGenerated seed="alpha@medias.local" label="Alpha" />);
    const firstImage = first.container.querySelector("img");
    if (!firstImage) throw new Error("expected generated avatar img element");
    expect(screen.getByRole("img", { name: "Alpha" })).toBeVisible();
    expect(firstImage.getAttribute("src")).toMatch(/^data:image\/svg\+xml/);
    await expectAxeClean(first.container);

    const sameSeed = render(<AvatarGenerated seed="alpha@medias.local" label="Alpha" />);
    expect(sameSeed.container.querySelector("img")?.getAttribute("src")).toBe(
      firstImage.getAttribute("src"),
    );

    const otherSeed = render(<AvatarGenerated seed="beta@medias.local" label="Beta" />);
    expect(otherSeed.container.querySelector("img")?.getAttribute("src")).not.toBe(
      firstImage.getAttribute("src"),
    );

    const identicon = render(
      <AvatarGenerated seed="alpha@medias.local" avatarStyle="identicon" label="Alpha" />,
    );
    expect(identicon.container.querySelector("img")?.getAttribute("src")).not.toBe(
      firstImage.getAttribute("src"),
    );
  });

  it("renders the supplied image with the generated avatar as fallback", async () => {
    const { container } = render(
      <AvatarGenerated
        seed="alpha@medias.local"
        imageSrc="https://example.com/avatar.png"
        label="Alpha"
      />,
    );
    const [supplied, generated] = container.querySelectorAll("img");
    if (!supplied || !generated) throw new Error("expected a supplied and a generated image");
    expect(supplied).toHaveAttribute("src", "https://example.com/avatar.png");
    expect(generated.getAttribute("src")).toMatch(/^data:image\/svg\+xml/);
    expect(screen.getByRole("img", { name: "Alpha" })).toBe(generated);
    await expectAxeClean(container);

    fireEvent.load(supplied);
    await waitFor(() => expect(screen.getByRole("img", { name: "Alpha" })).toBe(supplied));
    expect(container.querySelectorAll("img")).toHaveLength(1);
    await expectAxeClean(container);
  });
});

describe("Button", () => {
  it("merges props, classes, refs, and click handlers with asChild and passes axe", async () => {
    const buttonRef = React.createRef<HTMLButtonElement>();
    const anchorRef = React.createRef<HTMLAnchorElement>();
    const calls: string[] = [];

    const { container } = render(
      <Button
        ref={buttonRef}
        asChild
        variant="outline"
        size="sm"
        className="from-button"
        onClick={() => calls.push("button")}
      >
        <a
          ref={anchorRef}
          href="/channels"
          className="from-child"
          onClick={(event) => {
            event.preventDefault();
            calls.push("child");
          }}
        >
          Open channels
        </a>
      </Button>,
    );

    const link = screen.getByRole("link", { name: "Open channels" });
    expect(link).toHaveAttribute("href", "/channels");
    expect(link.className).toContain("from-button");
    expect(link.className).toContain("from-child");
    expect(buttonRef.current).toBe(link);
    expect(anchorRef.current).toBe(link);

    fireEvent.click(link);
    expect(calls).toEqual(["child"]);

    const combinedCalls: string[] = [];
    render(
      <Button asChild onClick={() => combinedCalls.push("button")}>
        <button type="button" onClick={() => combinedCalls.push("child")}>
          Combined action
        </button>
      </Button>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Combined action" }));
    expect(combinedCalls).toEqual(["child", "button"]);

    await expectAxeClean(container);
  });

  it("blocks clicks on disabled asChild and exposes loading state cleanly", async () => {
    const childClick = vi.fn();
    const buttonClick = vi.fn();

    const { container } = render(
      <div>
        <Button asChild disabled onClick={buttonClick}>
          <a href="/blocked" onClick={childClick}>
            Blocked link
          </a>
        </Button>
        <Button type="button" loading onClick={buttonClick}>
          Saving
        </Button>
      </div>,
    );

    const blockedLink = screen.getByRole("link", { name: "Blocked link" });
    expect(blockedLink).toHaveAttribute("aria-disabled", "true");
    const clickEvent = new MouseEvent("click", { bubbles: true, cancelable: true });
    blockedLink.dispatchEvent(clickEvent);
    expect(clickEvent.defaultPrevented).toBe(true);
    expect(childClick).not.toHaveBeenCalled();
    expect(buttonClick).not.toHaveBeenCalled();

    const loadingButton = screen.getByRole("button", { name: "Saving" });
    expect(loadingButton).toBeDisabled();
    expect(loadingButton).toHaveAttribute("aria-busy", "true");
    expect(loadingButton.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    fireEvent.click(loadingButton);
    expect(buttonClick).not.toHaveBeenCalled();

    await expectAxeClean(container);
  });
});

describe("QueueTimezonePicker", () => {
  it("renders inline, ranks substring before gap matches, prevents Enter form submit, and selects via ArrowDown + Enter", async () => {
    const onSubmit = vi.fn();
    const onChange = vi.fn();

    function PickerHarness() {
      const [zone, setZone] = React.useState("UTC");
      return (
        <I18nProvider>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              onSubmit();
            }}
          >
            <QueueTimezonePicker
              value={zone}
              disabled={false}
              onChange={(next) => {
                onChange(next);
                setZone(next);
              }}
            />
          </form>
        </I18nProvider>
      );
    }

    const { container } = render(<PickerHarness />);
    const trigger = screen.getByRole("button", { name: "Queue timezone: UTC" });
    await expectAxeClean(container);

    fireEvent.click(trigger);
    const searchInput = screen.getByRole("textbox", { name: "Search timezones…" });
    const panel = searchInput.closest<HTMLElement>("[data-menu-surface]");
    expect(panel).not.toBeNull();
    expect(container.contains(panel)).toBe(true);
    expect(panel).not.toHaveAttribute("popover");

    fireEvent.change(searchInput, { target: { value: "tokyo" } });
    fireEvent.keyDown(searchInput, { key: "Enter" });
    expect(onSubmit).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();

    const tokyoOptions = screen.getAllByRole("option");
    expect(tokyoOptions[0]).toHaveTextContent("Asia/Tokyo");
    await expectAxeClean(container);

    fireEvent.change(searchInput, { target: { value: "nyrk" } });
    const gapOptions = screen.getAllByRole("option");
    expect(gapOptions.some((option) => option.textContent?.includes("America/New York"))).toBe(
      true,
    );

    fireEvent.change(searchInput, { target: { value: "zzzz-no-zone" } });
    expect(screen.getByText("No timezones found.")).toBeInTheDocument();
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    await expectAxeClean(container);

    fireEvent.change(searchInput, { target: { value: "tokyo" } });
    fireEvent.keyDown(searchInput, { key: "ArrowDown" });
    const tokyoOption = screen.getByRole("option", { name: "Asia/Tokyo" });
    expect(tokyoOption).toHaveFocus();

    fireEvent.keyDown(tokyoOption, { key: "Enter" });
    expect(onChange).toHaveBeenCalledWith("Asia/Tokyo");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
    expect(trigger).toHaveTextContent("Asia/Tokyo");
  });

  it("finds and selects the canonical API matrix zones", () => {
    const onChange = vi.fn();

    function MatrixHarness() {
      const [zone, setZone] = React.useState("UTC");
      return (
        <I18nProvider>
          <QueueTimezonePicker
            value={zone}
            disabled={false}
            onChange={(next) => {
              onChange(next);
              setZone(next);
            }}
          />
        </I18nProvider>
      );
    }

    render(<MatrixHarness />);
    const trigger = screen.getByRole("button", { name: "Queue timezone: UTC" });

    for (const zone of ["Pacific/Kiritimati", "Asia/Kathmandu", "Australia/Lord_Howe"]) {
      fireEvent.click(trigger);
      const searchInput = screen.getByRole("textbox", { name: "Search timezones…" });
      fireEvent.change(searchInput, { target: { value: zone } });
      fireEvent.keyDown(searchInput, { key: "ArrowDown" });
      const option = screen.getByRole("option", { name: zone.replaceAll("_", " ") });
      expect(option).toHaveFocus();
      fireEvent.keyDown(option, { key: "Enter" });
      expect(onChange).toHaveBeenLastCalledWith(zone);
    }
  });

  it("does not offer rejected aliases but still displays a legacy queue timezone", () => {
    render(
      <I18nProvider>
        <QueueTimezonePicker value="Factory" onChange={() => {}} disabled={false} />
      </I18nProvider>,
    );

    const trigger = screen.getByRole("button", { name: "Queue timezone: Factory" });
    expect(trigger).toHaveTextContent("Factory");
    fireEvent.click(trigger);
    expect(screen.getByRole("option", { name: "Factory" })).toBeInTheDocument();

    const searchInput = screen.getByRole("textbox", { name: "Search timezones…" });
    fireEvent.change(searchInput, { target: { value: "US/Eastern" } });
    expect(screen.queryByRole("option", { name: "US/Eastern" })).not.toBeInTheDocument();
    fireEvent.change(searchInput, { target: { value: "GMT" } });
    expect(screen.queryByRole("option", { name: "GMT" })).not.toBeInTheDocument();
  });

  it("closes on Escape and restores focus to trigger without closing an enclosing modal dialog", async () => {
    const onDialogOpenChange = vi.fn();
    const onOpenChange = vi.fn();

    render(
      <I18nProvider>
        <CenterDialog open onOpenChange={onDialogOpenChange}>
          <CenterDialogContent aria-describedby={undefined}>
            <CenterDialogHeader>
              <CenterDialogTitle>Edit queue</CenterDialogTitle>
            </CenterDialogHeader>
            <QueueTimezonePicker
              value="UTC"
              onChange={() => {}}
              onOpenChange={onOpenChange}
              disabled={false}
            />
          </CenterDialogContent>
        </CenterDialog>
      </I18nProvider>,
    );

    const trigger = screen.getByRole("button", { name: "Queue timezone: UTC" });
    fireEvent.click(trigger);
    const searchInput = screen.getByRole("textbox", { name: "Search timezones…" });
    expect(onOpenChange).toHaveBeenLastCalledWith(true);

    fireEvent.keyDown(searchInput, { key: "Escape" });
    await waitFor(() =>
      expect(screen.queryByRole("textbox", { name: "Search timezones…" })).not.toBeInTheDocument(),
    );
    expect(trigger).toHaveFocus();
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    expect(onDialogOpenChange).not.toHaveBeenCalled();

    fireEvent.click(trigger);
    expect(screen.getByRole("textbox", { name: "Search timezones…" })).toBeInTheDocument();
    trigger.focus();
    fireEvent.keyDown(trigger, { key: "Escape" });
    await waitFor(() =>
      expect(screen.queryByRole("textbox", { name: "Search timezones…" })).not.toBeInTheDocument(),
    );
    expect(trigger).toHaveFocus();
    expect(onDialogOpenChange).not.toHaveBeenCalled();
  });
});

describe("TimeOfDayField", () => {
  it("types HH:mm values with leading zeros, focuses hour on background click, supports clock popover selects, and passes axe", async () => {
    const onChange = vi.fn();

    function TimeHarness() {
      const [value, setValue] = React.useState("07:17");
      return (
        <I18nProvider>
          <TimeOfDayField
            value={value}
            label="Slot time"
            onChange={(next) => {
              onChange(next);
              setValue(next);
            }}
          />
        </I18nProvider>
      );
    }

    const { container } = render(<TimeHarness />);
    const group = screen.getByRole("group", { name: "Slot time" });
    const hourSpin = screen.getByRole("spinbutton", { name: /hour/i });
    const minuteSpin = screen.getByRole("spinbutton", { name: /minute/i });

    expect(hourSpin).toHaveAttribute("aria-valuenow", "7");
    expect(minuteSpin).toHaveAttribute("aria-valuenow", "17");
    await expectAxeClean(container);

    fireEvent.click(group);
    expect(hourSpin).toHaveFocus();
    expect(onChange).not.toHaveBeenCalled();

    const typeDigit = (input: HTMLElement, digit: string) => {
      const beforeInput = new InputEvent("beforeinput", {
        bubbles: true,
        cancelable: true,
        inputType: "insertText",
        data: digit,
      });
      fireEvent(input, beforeInput);
      if (!beforeInput.defaultPrevented) {
        fireEvent.input(input, { target: { value: digit }, data: digit, inputType: "insertText" });
      }
    };

    typeDigit(hourSpin, "1");
    typeDigit(hourSpin, "4");
    expect(onChange).toHaveBeenLastCalledWith("14:17");
    expect(hourSpin).toHaveAttribute("aria-valuenow", "14");
    expect(minuteSpin).toHaveFocus();

    typeDigit(minuteSpin, "0");
    typeDigit(minuteSpin, "5");
    expect(onChange).toHaveBeenLastCalledWith("14:05");
    expect(minuteSpin).toHaveAttribute("aria-valuenow", "5");

    const clockButton = screen.getByRole("button", { name: "Choose time" });
    clockButton.focus();
    fireEvent.click(clockButton);
    await expectAxeClean(container);

    const hourSelect = screen.getByRole("combobox", { name: "Hour" });
    fireEvent.click(hourSelect);
    const hourOptions = screen.getAllByRole("option");
    expect(hourOptions).toHaveLength(24);
    fireEvent.click(screen.getByRole("option", { name: "09" }));
    expect(onChange).toHaveBeenLastCalledWith("09:05");

    const minuteSelect = screen.getByRole("combobox", { name: "Minute" });
    fireEvent.click(minuteSelect);
    const minuteOptions = screen.getAllByRole("option");
    expect(minuteOptions).toHaveLength(60);
    fireEvent.click(screen.getByRole("option", { name: "30" }));
    expect(onChange).toHaveBeenLastCalledWith("09:30");

    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    await waitFor(() => expect(clockButton).toHaveFocus());
    expect(screen.queryByRole("dialog", { name: "Choose time" })).not.toBeInTheDocument();
  });

  it("rejects out-of-range typed digits instead of coercing them", () => {
    const onChange = vi.fn();
    const onEditingChange = vi.fn();

    function TimeHarness() {
      const [value, setValue] = React.useState("07:17");
      return (
        <I18nProvider>
          <TimeOfDayField
            value={value}
            label="Slot time"
            onChange={(next) => {
              onChange(next);
              setValue(next);
            }}
            onEditingChange={onEditingChange}
          />
        </I18nProvider>
      );
    }

    render(<TimeHarness />);
    const hourSpin = screen.getByRole("spinbutton", { name: /hour/i });
    const minuteSpin = screen.getByRole("spinbutton", { name: /minute/i });
    const typeDigit = (input: HTMLElement, digit: string) => {
      fireEvent(
        input,
        new InputEvent("beforeinput", {
          bubbles: true,
          cancelable: true,
          inputType: "insertText",
          data: digit,
        }),
      );
    };

    hourSpin.focus();
    typeDigit(hourSpin, "2");
    typeDigit(hourSpin, "4");

    expect(screen.getByRole("alert")).toHaveTextContent("Use a time from 00:00 to 23:59.");
    expect(onChange).not.toHaveBeenCalledWith("04:17");
    expect(hourSpin).not.toHaveAttribute("aria-valuenow", "4");
    expect(hourSpin).not.toHaveAttribute("aria-valuetext", "04");
    expect(onEditingChange).toHaveBeenLastCalledWith(true);

    typeDigit(hourSpin, "3");
    expect(onChange).toHaveBeenLastCalledWith("23:17");
    expect(hourSpin).toHaveAttribute("aria-valuetext", "23");
    expect(onEditingChange).toHaveBeenLastCalledWith(false);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    minuteSpin.focus();
    typeDigit(minuteSpin, "9");
    expect(onChange).toHaveBeenLastCalledWith("23:09");
    typeDigit(minuteSpin, "9");

    expect(screen.getByRole("alert")).toHaveTextContent("Use a time from 00:00 to 23:59.");
    expect(onChange).not.toHaveBeenCalledWith("23:99");
    expect(onEditingChange).toHaveBeenLastCalledWith(true);
  });
});
