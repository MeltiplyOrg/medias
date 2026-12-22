import { beforeAll, describe, expect, it } from "vite-plus/test";

import { formatUsername, postDateFormatters, workspaceRoleLabel } from "./format";

beforeAll(() => {
  for (const timeZone of ["America/New_York", "Asia/Tokyo"]) postDateFormatters("en", timeZone);
});

describe("formatUsername", () => {
  it.each([
    ["a bare name", "medias", "@medias"],
    ["a name that has its at sign", "@medias", "@medias"],
    ["a padded name", "  medias  ", "@medias"],
    ["a name outside ASCII", "bánh", "@bánh"],
    ["a blank name", "   ", null],
    ["no name", undefined, null],
    ["a null name", null, null],
  ])("%s", (_example, raw, username) => {
    expect(formatUsername(raw)).toEqual(username);
  });
});

describe("workspaceRoleLabel", () => {
  const translate = (message: string) => `[${message}]`;

  it.each([
    ["admin", "[Admin]"],
    ["editor", "[Editor]"],
    ["viewer", "[Viewer]"],
  ] as const)("the %s role", (role, label) => {
    expect(workspaceRoleLabel(translate, role)).toEqual(label);
  });
});

describe("postDateFormatters", () => {
  const instant = new Date("2026-01-01T04:30:00.000Z");

  it.each([
    ["a zone behind UTC", "America/New_York", "Dec 31", "11:30 PM"],
    ["a zone ahead of UTC", "Asia/Tokyo", "Jan 1", "01:30 PM"],
  ])("%s", (_example, timeZone, day, time) => {
    const formatters = postDateFormatters("en", timeZone);

    expect(formatters.day.format(instant)).toEqual(day);
    expect(formatters.time.format(instant)).toEqual(time);
  });

  it.each([
    ["German", "de", "31. Dez.", "23:30"],
    ["Spanish", "es", "31 dic", "23:30"],
  ] as const)("uses %s month and hour conventions", (_example, language, day, time) => {
    const formatters = postDateFormatters(language, "America/New_York");

    expect(formatters.day.format(instant)).toEqual(day);
    expect(formatters.time.format(instant)).toEqual(time);
  });

  it("keeps formatters for different languages separate", () => {
    expect(postDateFormatters("de", "Asia/Kolkata")).not.toBe(
      postDateFormatters("en", "Asia/Kolkata"),
    );
  });

  it("the same zone twice", () => {
    const first = postDateFormatters("en", "Asia/Kolkata");

    expect(postDateFormatters("en", "Asia/Kolkata")).toBe(first);
  });

  it("a zone followed by three others stays cached", () => {
    const first = postDateFormatters("en", "Europe/Paris");
    for (const zone of ["Europe/Rome", "Europe/Oslo", "Europe/Riga"]) {
      postDateFormatters("en", zone);
    }

    expect(postDateFormatters("en", "Europe/Paris")).toBe(first);
  });

  it("a zone followed by four others is rebuilt", () => {
    const first = postDateFormatters("en", "Africa/Cairo");
    for (const zone of ["Africa/Lagos", "Africa/Accra", "Africa/Tunis", "Africa/Algiers"]) {
      postDateFormatters("en", zone);
    }

    expect(postDateFormatters("en", "Africa/Cairo")).not.toBe(first);
  });
});
