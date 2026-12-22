import { mediaUploadMaximum } from "@medias/domain";

import {
  ascii,
  corrupt,
  MediaInspectionError,
  mp4BoxesIn,
  type InspectedMedia,
  type Mp4Box,
  type RangeReader,
  unsupported,
  u32be,
  u64be,
} from "./media-inspection";
import { inspectImage } from "./media-inspector-images";
import { scanMp4 } from "./media-inspector-mp4-scan";
import { inspectFragmentedMedia, type FragmentTrackTiming } from "./media-inspector-mp4-fragments";

export { MediaInspectionError };
export type { InspectedMedia };

function childBox(bytes: Uint8Array, parent: Mp4Box, type: string): Mp4Box | undefined {
  return mp4BoxesIn(bytes, parent.contentStart, parent.end).find((box) => box.type === type);
}

function durationFromMvhd(bytes: Uint8Array, box: Mp4Box): number | null {
  const version = bytes[box.contentStart] ?? 0;
  const timescaleOffset = box.contentStart + (version === 1 ? 20 : 12);
  const durationOffset = box.contentStart + (version === 1 ? 24 : 16);
  if (durationOffset + (version === 1 ? 8 : 4) > box.end) return null;
  const timescale = u32be(bytes, timescaleOffset);
  const duration = version === 1 ? u64be(bytes, durationOffset) : u32be(bytes, durationOffset);
  return timescale > 0 && duration > 0 ? duration / timescale : null;
}

function durationFromMdhd(bytes: Uint8Array, mdia: Mp4Box): number | null {
  const mdhd = childBox(bytes, mdia, "mdhd");
  if (!mdhd) return null;
  return durationFromMvhd(bytes, mdhd);
}

function nestedBox(bytes: Uint8Array, parent: Mp4Box, path: readonly string[]): Mp4Box | undefined {
  let current: Mp4Box | undefined = parent;
  for (const type of path) {
    if (!current) return undefined;
    current = childBox(bytes, current, type);
  }
  return current;
}

function sampleEntryTypes(bytes: Uint8Array, trak: Mp4Box): string[] {
  const stsd = nestedBox(bytes, trak, ["mdia", "minf", "stbl", "stsd"]);
  if (!stsd || stsd.contentStart + 8 > stsd.end) return [];
  try {
    return mp4BoxesIn(bytes, stsd.contentStart + 8, stsd.end).map((box) => box.type);
  } catch {
    return [];
  }
}

function trackHandler(bytes: Uint8Array, trak: Mp4Box): string | null {
  const hdlr = nestedBox(bytes, trak, ["mdia", "hdlr"]);
  if (!hdlr || hdlr.contentStart + 12 > hdlr.end) return null;
  return ascii(bytes, hdlr.contentStart + 8);
}

interface TrackDimensions {
  readonly height: number;
  readonly width: number;
}

interface ParsedMoov {
  readonly audioCodecs: readonly string[];
  readonly durationSeconds: number | null;
  readonly extendsDurationSeconds: number | null;
  readonly fragmentTracks: readonly FragmentTrackTiming[];
  readonly height: number;
  readonly videoCodecs: readonly string[];
  readonly width: number;
}

function trackDimensions(bytes: Uint8Array, trak: Mp4Box): TrackDimensions | null {
  const tkhd = childBox(bytes, trak, "tkhd");
  if (!tkhd || tkhd.end - tkhd.contentStart < 8) return null;
  const width = u32be(bytes, tkhd.end - 8) / 65536;
  const height = u32be(bytes, tkhd.end - 4) / 65536;
  if (width > 0 && height > 0) return { height: Math.round(height), width: Math.round(width) };
  return null;
}

function mergeVideoDimensions(
  current: TrackDimensions | null,
  bytes: Uint8Array,
  trak: Mp4Box,
): TrackDimensions {
  const dimensions = trackDimensions(bytes, trak);
  if (!dimensions || dimensions.width < 1 || dimensions.height < 1) {
    throw unsupported("The MP4 video track has no inspectable dimensions.");
  }
  if (!current) return dimensions;
  const currentLongEdge = Math.max(current.width, current.height);
  const nextLongEdge = Math.max(dimensions.width, dimensions.height);
  if (nextLongEdge !== currentLongEdge) {
    return nextLongEdge > currentLongEdge ? dimensions : current;
  }
  return dimensions.width * dimensions.height > current.width * current.height
    ? dimensions
    : current;
}

function trackId(bytes: Uint8Array, trak: Mp4Box): number | null {
  const tkhd = childBox(bytes, trak, "tkhd");
  if (!tkhd) return null;
  const version = bytes[tkhd.contentStart] ?? 0;
  const offset = tkhd.contentStart + (version === 1 ? 20 : 12);
  return offset + 4 <= tkhd.end ? u32be(bytes, offset) : null;
}

function mediaTimescale(bytes: Uint8Array, trak: Mp4Box): number | null {
  const mdhd = nestedBox(bytes, trak, ["mdia", "mdhd"]);
  if (!mdhd) return null;
  const version = bytes[mdhd.contentStart] ?? 0;
  const offset = mdhd.contentStart + (version === 1 ? 20 : 12);
  if (offset + 4 > mdhd.end) return null;
  const timescale = u32be(bytes, offset);
  return timescale > 0 ? timescale : null;
}

interface TrackExtensionDefaults {
  readonly sampleDuration: number;
  readonly sampleSize: number;
}

function trackExtensionDefaults(
  bytes: Uint8Array,
  children: readonly Mp4Box[],
): ReadonlyMap<number, TrackExtensionDefaults> {
  const movieExtensions = children.find((box) => box.type === "mvex");
  if (!movieExtensions) return new Map();
  const defaults = new Map<number, TrackExtensionDefaults>();
  for (const extension of mp4BoxesIn(bytes, movieExtensions.contentStart, movieExtensions.end)) {
    if (extension.type !== "trex") continue;
    if (extension.contentStart + 24 > extension.end) {
      throw corrupt("The MP4 track extension defaults are truncated.");
    }
    defaults.set(u32be(bytes, extension.contentStart + 4), {
      sampleDuration: u32be(bytes, extension.contentStart + 12),
      sampleSize: u32be(bytes, extension.contentStart + 16),
    });
  }
  return defaults;
}

function movieTimescale(bytes: Uint8Array, box: Mp4Box | undefined): number | null {
  if (!box) return null;
  const version = bytes[box.contentStart] ?? 0;
  const offset = box.contentStart + (version === 1 ? 20 : 12);
  if (offset + 4 > box.end) return null;
  const timescale = u32be(bytes, offset);
  return timescale > 0 ? timescale : null;
}

function movieExtendsDuration(
  bytes: Uint8Array,
  children: readonly Mp4Box[],
  timescale: number | null,
): number | null {
  const movieExtensions = children.find((box) => box.type === "mvex");
  if (!movieExtensions || !timescale) return null;
  const header = mp4BoxesIn(bytes, movieExtensions.contentStart, movieExtensions.end).find(
    (box) => box.type === "mehd",
  );
  if (!header) return null;
  const version = bytes[header.contentStart] ?? 0;
  const offset = header.contentStart + 4;
  if (offset + (version === 1 ? 8 : 4) > header.end) return null;
  const duration = version === 1 ? u64be(bytes, offset) : u32be(bytes, offset);
  return duration > 0 ? duration / timescale : null;
}

function parseMoov(bytes: Uint8Array): ParsedMoov {
  const children = mp4BoxesIn(bytes, 0, bytes.length);
  const mvhd = children.find((box) => box.type === "mvhd");
  let durationSeconds = mvhd ? durationFromMvhd(bytes, mvhd) : null;
  let video: TrackDimensions | null = null;
  const videoCodecs = new Set<string>();
  const audioCodecs = new Set<string>();
  const fragmentTracks: FragmentTrackTiming[] = [];
  const extensionDefaults = trackExtensionDefaults(bytes, children);
  for (const trak of children.filter((box) => box.type === "trak")) {
    const handler = trackHandler(bytes, trak);
    const entries = sampleEntryTypes(bytes, trak);
    const id = trackId(bytes, trak);
    const timescale = mediaTimescale(bytes, trak);
    if (id !== null && timescale !== null) {
      fragmentTracks.push({
        defaultSampleDuration: extensionDefaults.get(id)?.sampleDuration ?? 0,
        defaultSampleSize: extensionDefaults.get(id)?.sampleSize ?? null,
        timescale,
        trackId: id,
      });
    }
    if (handler === "vide") {
      for (const type of entries) videoCodecs.add(type);
      video = mergeVideoDimensions(video, bytes, trak);
      durationSeconds ??= (() => {
        const mdia = childBox(bytes, trak, "mdia");
        return mdia ? durationFromMdhd(bytes, mdia) : null;
      })();
    } else if (handler === "soun") {
      for (const type of entries) audioCodecs.add(type);
    }
  }
  if (!video) {
    throw unsupported("The MP4 video has no inspectable video track.");
  }
  return {
    audioCodecs: [...audioCodecs],
    durationSeconds,
    extendsDurationSeconds: movieExtendsDuration(bytes, children, movieTimescale(bytes, mvhd)),
    fragmentTracks,
    height: video.height,
    videoCodecs: [...videoCodecs],
    width: video.width,
  };
}

async function inspectMp4(reader: RangeReader, size: number): Promise<InspectedMedia> {
  const scanned = await scanMp4(reader, size);
  if (
    scanned.majorBrand === "qt  " ||
    scanned.brands.every(
      (brand) =>
        brand !== "mp41" &&
        brand !== "mp42" &&
        brand !== "isom" &&
        brand !== "iso2" &&
        brand !== "iso3" &&
        brand !== "iso4" &&
        brand !== "iso5" &&
        brand !== "iso6" &&
        brand !== "avc1",
    )
  ) {
    throw unsupported("The video is not an MP4 media file. Convert it to MP4 before uploading.");
  }
  const parsed = parseMoov(scanned.moov);
  if (
    parsed.videoCodecs.length === 0 ||
    !parsed.videoCodecs.every((type) => type === "avc1" || type === "avc3")
  ) {
    throw unsupported("The MP4 video track is not H.264. Convert it to H.264 before uploading.");
  }
  if (parsed.audioCodecs.length > 0 && !parsed.audioCodecs.every((type) => type === "mp4a")) {
    throw unsupported(
      "The MP4 audio track is not AAC. Convert it to AAC or remove it before uploading.",
    );
  }
  const fragmented = inspectFragmentedMedia(
    scanned.fragments,
    parsed.fragmentTracks,
    scanned.mediaDataRanges,
  );
  if (!fragmented.mediaDataComplete) {
    throw corrupt("The MP4 fragment media data is missing.");
  }
  const durationSeconds =
    parsed.durationSeconds ?? fragmented.durationSeconds ?? parsed.extendsDurationSeconds;
  if (durationSeconds === null || durationSeconds <= 0) {
    throw corrupt("The MP4 video duration could not be inspected.");
  }
  return {
    contentType: "video/mp4",
    durationSeconds,
    height: parsed.height,
    width: parsed.width,
  };
}

export async function inspectMedia(
  reader: RangeReader,
  size: number,
  declaredContentType: string,
): Promise<InspectedMedia> {
  const maximumBytes = mediaUploadMaximum(declaredContentType);
  if (maximumBytes !== null && size > maximumBytes) {
    throw unsupported("The media exceeds the publish-ready upload size limit.");
  }
  if (declaredContentType === "video/mp4") return inspectMp4(reader, size);
  if (
    declaredContentType !== "image/jpeg" &&
    declaredContentType !== "image/png" &&
    declaredContentType !== "image/webp"
  ) {
    throw new MediaInspectionError(
      "unsupported_media_type",
      `The media type ${declaredContentType} is not publish-ready.`,
    );
  }
  const dimensions = await inspectImage(reader, size, declaredContentType);
  return {
    contentType: declaredContentType,
    durationSeconds: null,
    height: dimensions.height,
    width: dimensions.width,
  };
}
