import { describe, expect, it } from "vite-plus/test";

import { partitionDuplicateFiles, sameFileFingerprint } from "./duplicate-files";

function file(name: string, size: number, lastModified: number, type = "image/png") {
  return { lastModified, name, size, type };
}

describe("duplicate file fingerprints", () => {
  it("dedupes identical rapid selections inside one batch and against existing files", () => {
    const existing = file("cover.png", 10, 1);
    const duplicate = file("cover.png", 10, 1);
    const secondDuplicate = file("cover.png", 10, 1);
    const different = file("cover.png", 11, 1);

    expect(partitionDuplicateFiles([duplicate, secondDuplicate, different], [existing])).toEqual({
      duplicates: [duplicate, secondDuplicate],
      unique: [different],
    });
  });

  it("keeps different files even when some metadata overlaps", () => {
    expect(sameFileFingerprint(file("cover.png", 10, 1), file("other.png", 10, 1))).toBe(false);
    expect(sameFileFingerprint(file("cover.png", 10, 1), file("cover.png", 11, 1))).toBe(false);
    expect(sameFileFingerprint(file("cover.png", 10, 1), file("cover.png", 10, 2))).toBe(false);
    expect(
      sameFileFingerprint(file("cover.png", 10, 1), file("cover.png", 10, 1, "video/mp4")),
    ).toBe(false);
  });
});
