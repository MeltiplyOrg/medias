import { deflateSync } from "node:zlib";

import { describe, expect, it } from "vite-plus/test";

import { inspectMedia, MediaInspectionError } from "../src/media-inspector";
import { scanMp4 } from "../src/media-inspector-mp4-scan";

function u32(value: number): number[] {
  return [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
}

function u32le(value: number): number[] {
  return [value & 0xff, (value >>> 8) & 0xff, (value >>> 16) & 0xff, (value >>> 24) & 0xff];
}

function ascii(value: string): number[] {
  return [...value].map((character) => character.charCodeAt(0));
}

function box(type: string, ...content: number[]): Uint8Array {
  return Uint8Array.from([...u32(content.length + 8), ...ascii(type), ...content]);
}

function crc32(bytes: readonly number[]): number {
  let value = 0xffffffff;
  for (const byte of bytes) {
    value ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? (value >>> 1) ^ 0xedb88320 : value >>> 1;
    }
  }
  return (value ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, payload: readonly number[] = []): number[] {
  const body = [...ascii(type), ...payload];
  return [...u32(payload.length), ...body, ...u32(crc32(body))];
}

function png(width: number, height: number): Uint8Array {
  const ihdr = [...u32(width), ...u32(height), 8, 6, 0, 0, 0];
  const scanlines = new Uint8Array((width * 4 + 1) * height);
  const idat = [...deflateSync(scanlines).values()];
  return Uint8Array.from([
    0x89,
    0x50,
    0x4e,
    0x47,
    0x0d,
    0x0a,
    0x1a,
    0x0a,
    ...pngChunk("IHDR", ihdr),
    ...pngChunk("IDAT", idat),
    ...pngChunk("IEND"),
  ]);
}

function jpeg(width: number, height: number): Uint8Array {
  return Uint8Array.from([
    0xff,
    0xd8,
    0xff,
    0xc0,
    0x00,
    0x0b,
    0x08,
    (height >>> 8) & 0xff,
    height & 0xff,
    (width >>> 8) & 0xff,
    width & 0xff,
    0x01,
    0x01,
    0x11,
    0x00,
    0xff,
    0xda,
    0x00,
    0x08,
    0x01,
    0x01,
    0x00,
    0x00,
    0x3f,
    0x00,
    0x10,
    0xff,
    0xd9,
  ]);
}

function riffChunk(type: string, payload: readonly number[]): number[] {
  const padding = payload.length % 2 === 0 ? [] : [0];
  return [...ascii(type), ...u32le(payload.length), ...payload, ...padding];
}

function webp(width: number, height: number): Uint8Array {
  const vp8x = [
    0,
    0,
    0,
    0,
    (width - 1) & 0xff,
    ((width - 1) >>> 8) & 0xff,
    ((width - 1) >>> 16) & 0xff,
    (height - 1) & 0xff,
    ((height - 1) >>> 8) & 0xff,
    ((height - 1) >>> 16) & 0xff,
  ];
  const bits = (width - 1) | ((height - 1) << 14);
  const vp8l = [
    0x2f,
    bits & 0xff,
    (bits >>> 8) & 0xff,
    (bits >>> 16) & 0xff,
    (bits >>> 24) & 0xff,
    0,
  ];
  const body = [...ascii("WEBP"), ...riffChunk("VP8X", vp8x), ...riffChunk("VP8L", vp8l)];
  return Uint8Array.from([...ascii("RIFF"), ...u32le(body.length), ...body]);
}

function fullBoxBytes(flags: number): number[] {
  return [0, (flags >>> 16) & 0xff, (flags >>> 8) & 0xff, flags & 0xff];
}

function movieHeader(timescale: number, duration: number): Uint8Array {
  return box("mvhd", 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...u32(timescale), ...u32(duration));
}

function mediaHeader(timescale: number, duration: number): Uint8Array {
  return box("mdhd", 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...u32(timescale), ...u32(duration));
}

function handler(type: string): Uint8Array {
  return box("hdlr", 0, 0, 0, 0, 0, 0, 0, 0, ...ascii(type), 0, 0, 0, 0);
}

function trackHeader(width: number, height: number, trackId = 1): Uint8Array {
  return box(
    "tkhd",
    0,
    0,
    0,
    7,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    ...u32(trackId),
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    ...u32(width * 65536),
    ...u32(height * 65536),
  );
}

function sampleDescription(type: string): Uint8Array {
  const entry = box(type);
  return box("stsd", 0, 0, 0, 0, 0, 0, 0, 1, ...entry);
}

function track(
  type: "vide" | "soun",
  codec: string,
  width = 0,
  height = 0,
  options: { duration?: number; timescale?: number; trackId?: number } = {},
): Uint8Array {
  const stbl = box("stbl", ...sampleDescription(codec));
  const minf = box("minf", ...stbl);
  const mdia = box(
    "mdia",
    ...mediaHeader(options.timescale ?? 1000, options.duration ?? 2500),
    ...handler(type),
    ...minf,
  );
  return box(
    "trak",
    ...(type === "vide" ? trackHeader(width, height, options.trackId ?? 1) : new Uint8Array()),
    ...mdia,
  );
}

function trackExtensionDefaults(
  trackId: number,
  defaultSampleDuration: number,
  defaultSampleSize = 0,
): Uint8Array {
  return box(
    "trex",
    0,
    0,
    0,
    0,
    ...u32(trackId),
    ...u32(1),
    ...u32(defaultSampleDuration),
    ...u32(defaultSampleSize),
    ...u32(0),
  );
}

function mp4(
  options: {
    audioCodec?: string;
    majorBrand?: string;
    videoCodec?: string;
  } = {},
): Uint8Array {
  const major = options.majorBrand ?? "mp42";
  const ftyp = box(
    "ftyp",
    ...ascii(major),
    0,
    0,
    0,
    0,
    ...ascii("mp42"),
    ...ascii("isom"),
    ...ascii("avc1"),
  );
  const moov = box(
    "moov",
    ...movieHeader(1000, 2500),
    ...track("vide", options.videoCodec ?? "avc1", 320, 240),
    ...(options.audioCodec === undefined ? [] : track("soun", options.audioCodec)),
  );
  const mdat = box("mdat", 0);
  return Uint8Array.from([...ftyp, ...mdat, ...moov]);
}

function movieFragment(
  sequence: number,
  explicitDecodeTime: boolean,
  dataOffset: number,
  includeDefaultSampleSize = true,
): Uint8Array {
  const tfhd = box(
    "tfhd",
    ...fullBoxBytes(includeDefaultSampleSize ? 0x20018 : 0x20008),
    ...u32(1),
    ...u32(100),
    ...(includeDefaultSampleSize ? u32(1) : []),
  );
  const tfdt = box("tfdt", 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
  const trun = box(
    "trun",
    ...fullBoxBytes(0x101),
    ...u32(10),
    ...u32(dataOffset),
    ...Array.from({ length: 10 }, () => u32(100)).flat(),
  );
  const traf = box("traf", ...tfhd, ...(explicitDecodeTime ? tfdt : []), ...trun);
  return box("moof", ...box("mfhd", 0, 0, 0, 0, ...u32(sequence)), ...traf);
}

function movieFragmentWithoutTrackHeader(sequence: number): Uint8Array {
  const trun = box(
    "trun",
    ...fullBoxBytes(0x101),
    ...u32(10),
    ...u32(8),
    ...Array.from({ length: 10 }, () => u32(100)).flat(),
  );
  return box("moof", ...box("mfhd", 0, 0, 0, 0, ...u32(sequence)), ...box("traf", ...trun));
}

function fragmentAddressedToPayload(
  sequence: number,
  explicitDecodeTime: boolean,
  bytesAfterFragmentBeforePayload: number,
  includeDefaultSampleSize = true,
): Uint8Array {
  const probe = movieFragment(sequence, explicitDecodeTime, 0, includeDefaultSampleSize);
  return movieFragment(
    sequence,
    explicitDecodeTime,
    probe.length + bytesAfterFragmentBeforePayload,
    includeDefaultSampleSize,
  );
}

function fragmentedMp4(
  options: {
    explicitDecodeTime?: boolean;
    missingTrailingMediaData?: boolean;
    missingTrailingTrackHeader?: boolean;
    sharedMediaData?: boolean;
    undersizedTrailingMediaData?: boolean;
    useTrackExtensionSize?: boolean;
  } = {},
): Uint8Array {
  const ftyp = box(
    "ftyp",
    ...ascii("iso6"),
    0,
    0,
    0,
    0,
    ...ascii("iso6"),
    ...ascii("iso6"),
    ...ascii("iso6"),
  );
  const videoTrack = track("vide", "avc1", 320, 240, {
    duration: 0,
    timescale: 1000,
    trackId: 1,
  });
  const moov = box(
    "moov",
    ...movieHeader(1000, 0),
    ...videoTrack,
    ...box("mvex", ...trackExtensionDefaults(1, 0, options.useTrackExtensionSize === true ? 1 : 0)),
  );
  if (options.sharedMediaData === true) {
    const includeHeaderSize = options.useTrackExtensionSize !== true;
    const secondProbeLength = movieFragment(2, false, 0, includeHeaderSize).length;
    const sharedFirst = fragmentAddressedToPayload(
      1,
      true,
      secondProbeLength + 8,
      includeHeaderSize,
    );
    const sharedSecond = fragmentAddressedToPayload(2, false, 8 + 10, includeHeaderSize);
    const sharedData = box("mdat", ...Array(20).fill(0));
    return Uint8Array.from([...ftyp, ...moov, ...sharedFirst, ...sharedSecond, ...sharedData]);
  }
  const first = fragmentAddressedToPayload(1, options.explicitDecodeTime !== false, 8);
  const hasTrailingFragment =
    options.missingTrailingMediaData === true ||
    options.missingTrailingTrackHeader === true ||
    options.undersizedTrailingMediaData === true;
  const trailing = !hasTrailingFragment
    ? []
    : options.missingTrailingTrackHeader === true
      ? movieFragmentWithoutTrackHeader(2)
      : fragmentAddressedToPayload(2, false, 8);
  const mdat = box("mdat", ...Array(10).fill(0));
  const undersized =
    options.undersizedTrailingMediaData === true ? box("mdat", ...Array(5).fill(0)) : [];
  return Uint8Array.from([...ftyp, ...moov, ...first, ...mdat, ...trailing, ...undersized]);
}

function readerFor(bytes: Uint8Array) {
  return async (offset: number, maximumBytes: number) =>
    bytes.subarray(offset, offset + maximumBytes);
}

async function inspectionError(bytes: Uint8Array, type: string): Promise<MediaInspectionError> {
  try {
    await inspectMedia(readerFor(bytes), bytes.length, type);
  } catch (error) {
    if (!(error instanceof MediaInspectionError)) throw error;
    return error;
  }
  throw new Error("inspection unexpectedly succeeded");
}

describe("inspectMedia", () => {
  it("reads PNG, JPEG, and WebP dimensions without decoding the object", async () => {
    for (const [bytes, contentType, width, height] of [
      [png(320, 240), "image/png", 320, 240],
      [jpeg(640, 480), "image/jpeg", 640, 480],
      [webp(800, 600), "image/webp", 800, 600],
    ] as const) {
      await expect(
        inspectMedia(readerFor(bytes), bytes.length, contentType),
      ).resolves.toMatchObject({ contentType, height, width });
    }
  });

  it("accepts MP4/H.264/AAC structure and reads duration", async () => {
    const bytes = mp4({ audioCodec: "mp4a" });
    await expect(inspectMedia(readerFor(bytes), bytes.length, "video/mp4")).resolves.toEqual({
      contentType: "video/mp4",
      durationSeconds: 2.5,
      height: 240,
      width: 320,
    });
  });

  it("reads valid images beyond the former metadata prefix limit", async () => {
    const complete = png(320, 240);
    const padding = pngChunk("zzZZ", Array(4 * 1024 * 1024).fill(0));
    const bytes = new Uint8Array(complete.length + padding.length);
    bytes.set(complete.subarray(0, complete.length - 12));
    bytes.set(padding, complete.length - 12);
    bytes.set(complete.subarray(complete.length - 12), complete.length - 12 + padding.length);

    await expect(inspectMedia(readerFor(bytes), bytes.length, "image/png")).resolves.toMatchObject({
      height: 240,
      width: 320,
    });
  });

  it("reads fragmented MP4 duration from fragment sample timing", async () => {
    const bytes = fragmentedMp4();
    await expect(inspectMedia(readerFor(bytes), bytes.length, "video/mp4")).resolves.toEqual({
      contentType: "video/mp4",
      durationSeconds: 1,
      height: 240,
      width: 320,
    });
  });

  it("reads small fragmented MP4s with one storage range request", async () => {
    const bytes = fragmentedMp4();
    let reads = 0;
    const countingReader = async (offset: number, maximumBytes: number) => {
      reads += 1;
      return bytes.subarray(offset, offset + maximumBytes);
    };

    await expect(inspectMedia(countingReader, bytes.length, "video/mp4")).resolves.toMatchObject({
      durationSeconds: 1,
    });
    expect(reads).toBe(1);
  });

  it("reads fragmented MP4 timing when fragment decode time is implicit", async () => {
    const bytes = fragmentedMp4({ explicitDecodeTime: false });
    await expect(inspectMedia(readerFor(bytes), bytes.length, "video/mp4")).resolves.toMatchObject({
      durationSeconds: 1,
    });
  });

  it("accepts fragmented MP4s when fragments share a later media data box", async () => {
    const bytes = fragmentedMp4({ sharedMediaData: true, useTrackExtensionSize: true });

    await expect(inspectMedia(readerFor(bytes), bytes.length, "video/mp4")).resolves.toMatchObject({
      durationSeconds: 2,
    });
  });

  it("rejects a fragmented MP4 whose final fragment has no media data", async () => {
    const bytes = fragmentedMp4({ missingTrailingMediaData: true });

    expect((await inspectionError(bytes, "video/mp4")).code).toBe("corrupt_media");
  });

  it("rejects a fragmented MP4 whose final track header is missing", async () => {
    const bytes = fragmentedMp4({ missingTrailingTrackHeader: true });

    expect((await inspectionError(bytes, "video/mp4")).code).toBe("corrupt_media");
  });

  it("rejects a fragmented MP4 whose final media data is incomplete", async () => {
    const bytes = fragmentedMp4({ undersizedTrailingMediaData: true });

    expect((await inspectionError(bytes, "video/mp4")).code).toBe("corrupt_media");
  });

  it("rejects images truncated after their dimensions", async () => {
    const truncatedPng = png(320, 240).subarray(0, 29);
    const truncatedJpeg = jpeg(640, 480).subarray(0, 15);
    const truncatedWebp = webp(800, 600).subarray(0, 30);
    for (const [bytes, contentType] of [
      [truncatedPng, "image/png"],
      [truncatedJpeg, "image/jpeg"],
      [truncatedWebp, "image/webp"],
    ] as const) {
      expect((await inspectionError(bytes, contentType)).code).toBe("corrupt_media");
    }
  });

  it("rejects an empty JPEG scan even when trailing bytes contain an end marker", async () => {
    const emptyScan = Uint8Array.from([
      ...jpeg(640, 480).subarray(0, 25),
      0xff,
      0xd9,
      0x99,
      0xff,
      0xd9,
    ]);

    expect((await inspectionError(emptyScan, "image/jpeg")).code).toBe("corrupt_media");
  });

  it("rejects MP4 metadata without media data", async () => {
    const bytes = mp4();
    const fileTypeSize =
      ((bytes[0] ?? 0) << 24) | ((bytes[1] ?? 0) << 16) | ((bytes[2] ?? 0) << 8) | (bytes[3] ?? 0);
    const mediaDataSize =
      ((bytes[fileTypeSize] ?? 0) << 24) |
      ((bytes[fileTypeSize + 1] ?? 0) << 16) |
      ((bytes[fileTypeSize + 2] ?? 0) << 8) |
      (bytes[fileTypeSize + 3] ?? 0);
    const withoutMediaData = Uint8Array.from([
      ...bytes.subarray(0, fileTypeSize),
      ...bytes.subarray(fileTypeSize + mediaDataSize),
    ]);

    expect((await inspectionError(withoutMediaData, "video/mp4")).code).toBe("corrupt_media");
  });

  it("rejects QuickTime, non-H.264 video, and non-AAC audio", async () => {
    for (const bytes of [
      mp4({ majorBrand: "qt  " }),
      mp4({ videoCodec: "hvc1" }),
      mp4({ audioCodec: "opus" }),
    ]) {
      expect((await inspectionError(bytes, "video/mp4")).code).toBe("unsupported_media");
    }
  });

  it("rejects MP4 metadata with too many top-level boxes", async () => {
    const source = mp4();
    const fileTypeSize =
      ((source[0] ?? 0) << 24) |
      ((source[1] ?? 0) << 16) |
      ((source[2] ?? 0) << 8) |
      (source[3] ?? 0);
    const padding = box("free");
    const padded = new Uint8Array(source.length + padding.length * 4_097);
    padded.set(source.subarray(0, fileTypeSize));
    for (let index = 0; index < 4_097; index += 1) {
      padded.set(padding, fileTypeSize + index * padding.length);
    }
    padded.set(source.subarray(fileTypeSize), fileTypeSize + padding.length * 4_097);

    expect((await inspectionError(padded, "video/mp4")).code).toBe("unsupported_media");
  });

  it("rejects forged or truncated media", async () => {
    expect((await inspectionError(png(320, 240), "image/jpeg")).code).toBe("corrupt_media");
    expect((await inspectionError(Uint8Array.from([1, 2, 3]), "image/png")).code).toBe(
      "corrupt_media",
    );
    const truncated = mp4().subarray(0, 20);
    expect((await inspectionError(truncated, "video/mp4")).code).toBe("corrupt_media");
    const truncatedJpeg = jpeg(640, 480).subarray(0, 10);
    expect((await inspectionError(truncatedJpeg, "image/jpeg")).code).toBe("corrupt_media");
  });

  it("inspects large PNG, JPEG, and WebP images with bounded range reads", async () => {
    const paddingSize = 4 * 1024 * 1024;
    const basePng = png(320, 240);
    const pngPad = pngChunk("zzZZ", Array(paddingSize).fill(0));
    const largePng = new Uint8Array(basePng.length + pngPad.length);
    largePng.set(basePng.subarray(0, basePng.length - 12));
    largePng.set(pngPad, basePng.length - 12);
    largePng.set(basePng.subarray(basePng.length - 12), basePng.length - 12 + pngPad.length);

    const baseJpeg = jpeg(640, 480);
    const largeJpeg = new Uint8Array(baseJpeg.length + paddingSize);
    largeJpeg.set(baseJpeg.subarray(0, baseJpeg.length - 2));
    largeJpeg.set(baseJpeg.subarray(baseJpeg.length - 2), baseJpeg.length - 2 + paddingSize);

    const baseWebp = webp(800, 600);
    const webpPad = riffChunk("JUNK", Array(paddingSize).fill(0));
    const largeWebp = new Uint8Array(baseWebp.length + webpPad.length);
    largeWebp.set(baseWebp);
    largeWebp.set(webpPad, baseWebp.length);
    const riffSize = largeWebp.length - 8;
    largeWebp[4] = riffSize & 0xff;
    largeWebp[5] = (riffSize >>> 8) & 0xff;
    largeWebp[6] = (riffSize >>> 16) & 0xff;
    largeWebp[7] = (riffSize >>> 24) & 0xff;

    for (const [bytes, contentType, width, height] of [
      [largePng, "image/png", 320, 240],
      [largeJpeg, "image/jpeg", 640, 480],
      [largeWebp, "image/webp", 800, 600],
    ] as const) {
      let maxRequest = 0;
      let totalRead = 0;
      const boundedReader = async (offset: number, maximumBytes: number) => {
        maxRequest = Math.max(maxRequest, maximumBytes);
        const slice = bytes.subarray(offset, offset + maximumBytes);
        totalRead += slice.length;
        return slice;
      };
      await expect(inspectMedia(boundedReader, bytes.length, contentType)).resolves.toMatchObject({
        contentType,
        height,
        width,
      });
      expect(maxRequest).toBeLessThanOrEqual(256 * 1024);
      expect(totalRead).toBeLessThanOrEqual(512 * 1024);
    }
  });

  it("inspects a near-limit PNG split into hundreds of 64 KiB IDAT chunks", async () => {
    const chunkPayloadSize = 64 * 1024;
    const idatCount = 370;
    const ihdr = Uint8Array.from([
      0x89,
      0x50,
      0x4e,
      0x47,
      0x0d,
      0x0a,
      0x1a,
      0x0a,
      ...pngChunk("IHDR", [...u32(4096), ...u32(1400), 8, 6, 0, 0, 0]),
    ]);
    const idatChunkSize = 12 + chunkPayloadSize;
    const iend = Uint8Array.from(pngChunk("IEND"));
    const iendOffset = ihdr.length + idatCount * idatChunkSize;
    const totalSize = iendOffset + iend.length;
    const idatHeader = Uint8Array.from([...u32(chunkPayloadSize), ...ascii("IDAT")]);
    let reads = 0;
    const syntheticPngReader = async (offset: number, maximumBytes: number) => {
      reads += 1;
      const length = Math.min(maximumBytes, Math.max(0, totalSize - offset));
      const out = new Uint8Array(length);
      const copySlice = (start: number, source: Uint8Array) => {
        const from = Math.max(offset, start);
        const to = Math.min(offset + length, start + source.length);
        if (from < to) {
          out.set(source.subarray(from - start, to - start), from - offset);
        }
      };
      copySlice(0, ihdr);
      const firstChunk = Math.max(0, Math.floor((offset - ihdr.length) / idatChunkSize));
      const lastChunk = Math.min(
        idatCount - 1,
        Math.floor((offset + length - 1 - ihdr.length) / idatChunkSize),
      );
      for (let index = firstChunk; index <= lastChunk; index += 1) {
        copySlice(ihdr.length + index * idatChunkSize, idatHeader);
      }
      copySlice(iendOffset, iend);
      return out;
    };

    await expect(inspectMedia(syntheticPngReader, totalSize, "image/png")).resolves.toEqual({
      contentType: "image/png",
      durationSeconds: null,
      height: 1400,
      width: 4096,
    });
    expect(reads).toBeLessThanOrEqual(110);
  });

  it("inspects a fragmented MP4 with more than 256 fragments", async () => {
    const ftyp = box(
      "ftyp",
      ...ascii("iso6"),
      0,
      0,
      0,
      0,
      ...ascii("iso6"),
      ...ascii("iso6"),
      ...ascii("iso6"),
    );
    const moov = box(
      "moov",
      ...movieHeader(1000, 0),
      ...track("vide", "avc1", 320, 240, { duration: 0, timescale: 1000, trackId: 1 }),
      ...box("mvex", ...trackExtensionDefaults(1, 0, 1)),
    );
    const fragmentCount = 270;
    const mdatPayloadSize = 70 * 1024;
    const mdatHeader = Uint8Array.from([...u32(mdatPayloadSize + 8), ...ascii("mdat")]);
    const sampleFragment = fragmentAddressedToPayload(1, false, 8);
    const stride = sampleFragment.length + mdatPayloadSize + 8;
    const fragmentsStart = ftyp.length + moov.length;
    const totalSize = fragmentsStart + fragmentCount * stride;
    let reads = 0;
    const syntheticMp4Reader = async (offset: number, maximumBytes: number) => {
      reads += 1;
      const length = Math.min(maximumBytes, Math.max(0, totalSize - offset));
      const out = new Uint8Array(length);
      const copySlice = (start: number, source: Uint8Array) => {
        const from = Math.max(offset, start);
        const to = Math.min(offset + length, start + source.length);
        if (from < to) {
          out.set(source.subarray(from - start, to - start), from - offset);
        }
      };
      copySlice(0, ftyp);
      copySlice(ftyp.length, moov);
      const firstFragment = Math.max(0, Math.floor((offset - fragmentsStart) / stride));
      const lastFragment = Math.min(
        fragmentCount - 1,
        Math.floor((offset + length - 1 - fragmentsStart) / stride),
      );
      for (let index = firstFragment; index <= lastFragment; index += 1) {
        const fragmentOffset = fragmentsStart + index * stride;
        copySlice(fragmentOffset, fragmentAddressedToPayload(index + 1, false, 8));
        copySlice(fragmentOffset + sampleFragment.length, mdatHeader);
      }
      return out;
    };

    await expect(inspectMedia(syntheticMp4Reader, totalSize, "video/mp4")).resolves.toEqual({
      contentType: "video/mp4",
      durationSeconds: fragmentCount,
      height: 240,
      width: 320,
    });
    expect(reads).toBeLessThanOrEqual(200);
  });

  it("rejects an MP4 fragment with more than 4,096 nested boxes quickly", async () => {
    const ftyp = box("ftyp", ...ascii("iso6"), 0, 0, 0, 0, ...ascii("iso6"));
    const moov = box(
      "moov",
      ...movieHeader(1000, 0),
      ...track("vide", "avc1", 320, 240, { duration: 0, timescale: 1000, trackId: 1 }),
      ...box("mvex", ...trackExtensionDefaults(1, 0, 1)),
    );
    const freeCount = 5_000;
    const freeBox = box("free");
    const moofPayload = new Uint8Array(freeCount * freeBox.length);
    for (let index = 0; index < freeCount; index += 1) {
      moofPayload.set(freeBox, index * freeBox.length);
    }
    const moof = Uint8Array.from([
      ...u32(moofPayload.length + 8),
      ...ascii("moof"),
      ...moofPayload,
    ]);
    const mdat = box("mdat", 0);
    const bytes = Uint8Array.from([...ftyp, ...moov, ...moof, ...mdat]);

    expect((await inspectionError(bytes, "video/mp4")).code).toBe("unsupported_media");
  });

  it("reports the largest dimensions across all MP4 video tracks and rejects invalid tracks", async () => {
    const ftyp = box("ftyp", ...ascii("mp42"), 0, 0, 0, 0, ...ascii("mp42"), ...ascii("isom"));
    const multiTrackMoov = box(
      "moov",
      ...movieHeader(1000, 2500),
      ...track("vide", "avc1", 320, 240, { trackId: 1 }),
      ...track("vide", "avc1", 3840, 2160, { trackId: 2 }),
    );
    const mdat = box("mdat", 0);
    const multiTrack = Uint8Array.from([...ftyp, ...mdat, ...multiTrackMoov]);

    await expect(
      inspectMedia(readerFor(multiTrack), multiTrack.length, "video/mp4"),
    ).resolves.toMatchObject({
      contentType: "video/mp4",
      height: 2160,
      width: 3840,
    });

    const invalidSecondTrackMoov = box(
      "moov",
      ...movieHeader(1000, 2500),
      ...track("vide", "avc1", 320, 240, { trackId: 1 }),
      ...track("vide", "avc1", 0, 0, { trackId: 2 }),
    );
    const invalidSecondTrack = Uint8Array.from([...ftyp, ...mdat, ...invalidSecondTrackMoov]);

    expect((await inspectionError(invalidSecondTrack, "video/mp4")).code).toBe("unsupported_media");

    const mixedOrientationMoov = box(
      "moov",
      ...movieHeader(1000, 2500),
      ...track("vide", "avc1", 1280, 720, { trackId: 1 }),
      ...track("vide", "avc1", 720, 1280, { trackId: 2 }),
    );
    const mixedOrientation = Uint8Array.from([...ftyp, ...mdat, ...mixedOrientationMoov]);

    await expect(
      inspectMedia(readerFor(mixedOrientation), mixedOrientation.length, "video/mp4"),
    ).resolves.toMatchObject({
      contentType: "video/mp4",
      height: 720,
      width: 1280,
    });
  });

  it("detaches MP4 metadata slices from 256 KiB prefetch buffers across many fragments", async () => {
    const ftyp = box("ftyp", ...ascii("iso6"), 0, 0, 0, 0, ...ascii("iso6"));
    const moov = box(
      "moov",
      ...movieHeader(1000, 0),
      ...track("vide", "avc1", 320, 240, { duration: 0, timescale: 1000, trackId: 1 }),
      ...box("mvex", ...trackExtensionDefaults(1, 0, 1)),
    );
    const fragmentCount = 550;
    const mdatPayloadSize = 300 * 1024;
    const mdatHeader = Uint8Array.from([...u32(mdatPayloadSize + 8), ...ascii("mdat")]);
    const sampleFragment = fragmentAddressedToPayload(1, false, 8);
    const stride = sampleFragment.length + mdatPayloadSize + 8;
    const fragmentsStart = ftyp.length + moov.length;
    const totalSize = fragmentsStart + fragmentCount * stride;
    const syntheticMp4Reader = async (offset: number, maximumBytes: number) => {
      const length = Math.min(maximumBytes, Math.max(0, totalSize - offset));
      const out = new Uint8Array(length);
      const copySlice = (start: number, source: Uint8Array) => {
        const from = Math.max(offset, start);
        const to = Math.min(offset + length, start + source.length);
        if (from < to) {
          out.set(source.subarray(from - start, to - start), from - offset);
        }
      };
      copySlice(0, ftyp);
      copySlice(ftyp.length, moov);
      const firstFragment = Math.max(0, Math.floor((offset - fragmentsStart) / stride));
      const lastFragment = Math.min(
        fragmentCount - 1,
        Math.floor((offset + length - 1 - fragmentsStart) / stride),
      );
      for (let index = firstFragment; index <= lastFragment; index += 1) {
        const fragmentOffset = fragmentsStart + index * stride;
        copySlice(fragmentOffset, fragmentAddressedToPayload(index + 1, false, 8));
        copySlice(fragmentOffset + sampleFragment.length, mdatHeader);
      }
      return out;
    };

    const scanned = await scanMp4(syntheticMp4Reader, totalSize);
    expect(scanned.fragments).toHaveLength(fragmentCount);
    expect(scanned.moov.buffer.byteLength).toBe(scanned.moov.byteLength);
    const retainedBackingBytes = scanned.fragments.reduce(
      (sum, fragment) => sum + fragment.bytes.buffer.byteLength,
      scanned.moov.buffer.byteLength,
    );
    const logicalMetadataBytes = scanned.fragments.reduce(
      (sum, fragment) => sum + fragment.bytes.byteLength,
      scanned.moov.byteLength,
    );
    expect(retainedBackingBytes).toBe(logicalMetadataBytes);
    expect(retainedBackingBytes).toBeLessThan(1024 * 1024);
  });

  it("caps MP4 storage range reads well below Worker subrequest limits", async () => {
    const spacing = 300 * 1024;
    const boxes = 900;
    const totalSize = boxes * spacing;
    let reads = 0;
    const syntheticReader = async (offset: number, maximumBytes: number) => {
      reads += 1;
      const out = new Uint8Array(Math.min(maximumBytes, Math.max(0, totalSize - offset)));
      if (offset % spacing === 0 && out.length >= 8) {
        const sizeBytes = u32(spacing);
        out.set(sizeBytes, 0);
        out.set(ascii("free"), 4);
      }
      return out;
    };

    let caught: MediaInspectionError | null = null;
    try {
      await inspectMedia(syntheticReader, totalSize, "video/mp4");
    } catch (error) {
      if (error instanceof MediaInspectionError) caught = error;
      else throw error;
    }
    expect(caught?.code).toBe("media_inspection_limit_exceeded");
    expect(reads).toBeLessThanOrEqual(768);
  });

  it("enforces the combined 16 MiB MP4 moov and moof metadata ceiling", async () => {
    const ftyp = box("ftyp", ...ascii("iso6"), 0, 0, 0, 0, ...ascii("iso6"));
    const moovSize = 9 * 1024 * 1024;
    const moofSize = 8 * 1024 * 1024;
    const totalSize = ftyp.length + moovSize + moofSize;
    const syntheticReader = async (offset: number, maximumBytes: number) => {
      const length = Math.min(maximumBytes, Math.max(0, totalSize - offset));
      const out = new Uint8Array(length);
      if (offset < ftyp.length) {
        out.set(ftyp.subarray(offset, Math.min(ftyp.length, offset + length)), 0);
      }
      const writeHeader = (boxOffset: number, size: number, type: string) => {
        if (boxOffset >= offset && boxOffset + 8 <= offset + length) {
          out.set(u32(size), boxOffset - offset);
          out.set(ascii(type), boxOffset - offset + 4);
        }
      };
      writeHeader(ftyp.length, moovSize, "moov");
      writeHeader(ftyp.length + moovSize, moofSize, "moof");
      return out;
    };

    let caught: MediaInspectionError | null = null;
    try {
      await inspectMedia(syntheticReader, totalSize, "video/mp4");
    } catch (error) {
      if (error instanceof MediaInspectionError) caught = error;
      else throw error;
    }
    expect(caught?.code).toBe("unsupported_media");
  });
});
