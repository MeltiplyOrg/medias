import { describe, expect, it } from "vite-plus/test";
import { translate } from "../composer/composer-test-fixtures";
import { singleLineInputError } from "./codepoint-input";

describe("single-line code point validation", () => {
  it("counts unicode text in code points", () => {
    expect(singleLineInputError("🚀".repeat(99), 100, translate)).toBeNull();
    expect(singleLineInputError("🚀".repeat(100), 100, translate)).toBeNull();
    expect(singleLineInputError("🚀".repeat(101), 100, translate)).toBe(
      "Use at most 100 characters.",
    );
  });

  it("rejects ASCII controls everywhere but directional controls only when requested", () => {
    expect(singleLineInputError("first\tsecond", 100, translate)).toBe(
      "Remove control characters.",
    );
    expect(singleLineInputError("first\u202Esecond", 100, translate)).toBeNull();
    expect(
      singleLineInputError("first\u202Esecond", 100, translate, {
        rejectDirectionalControls: true,
      }),
    ).toBe("Remove line breaks, tabs, and direction control characters.");
  });
});
