import {
  corrupt,
  mp4BoxesIn,
  type Mp4Box,
  type Mp4BoxBudget,
  unsupported,
  u32be,
  u64be,
} from "./media-inspection";

export interface FragmentTrackTiming {
  readonly defaultSampleDuration: number;
  readonly defaultSampleSize: number | null;
  readonly timescale: number;
  readonly trackId: number;
}

export interface MovieFragment {
  readonly bytes: Uint8Array;
  readonly offset: number;
}

export interface MediaDataRange {
  readonly end: number;
  readonly start: number;
}

export interface FragmentedMediaInspection {
  readonly durationSeconds: number | null;
  readonly mediaDataComplete: boolean;
}

interface TrackFragmentHeader {
  readonly baseDataOffset: number | null;
  readonly defaultBaseIsMoof: boolean;
  readonly defaultSampleDuration: number | null;
  readonly defaultSampleSize: number | null;
  readonly trackId: number;
}

interface FragmentRun {
  readonly dataOffset: number | null;
  readonly durationTicks: number | null;
  readonly sizeBytes: number | null;
}

const maximumFragmentSamples = 1_000_000;

function fullBoxFlags(bytes: Uint8Array, box: Mp4Box): number {
  return u32be(bytes, box.contentStart) & 0xffffff;
}

function requireBoxBytes(box: Mp4Box, end: number, message: string): void {
  if (end > box.end) throw corrupt(message);
}

function parseTrackFragmentHeader(bytes: Uint8Array, box: Mp4Box): TrackFragmentHeader | null {
  if (box.contentStart + 8 > box.end) return null;
  const flags = fullBoxFlags(bytes, box);
  let offset = box.contentStart + 4;
  const trackId = u32be(bytes, offset);
  offset += 4;
  let baseDataOffset: number | null = null;
  if (flags & 0x1) {
    requireBoxBytes(box, offset + 8, "The MP4 fragment track header is truncated.");
    baseDataOffset = u64be(bytes, offset);
    offset += 8;
  }
  if (flags & 0x2) {
    requireBoxBytes(box, offset + 4, "The MP4 fragment track header is truncated.");
    offset += 4;
  }
  let defaultSampleDuration: number | null = null;
  if (flags & 0x8) {
    requireBoxBytes(box, offset + 4, "The MP4 fragment track header is truncated.");
    defaultSampleDuration = u32be(bytes, offset);
    offset += 4;
  }
  let defaultSampleSize: number | null = null;
  if (flags & 0x10) {
    requireBoxBytes(box, offset + 4, "The MP4 fragment track header is truncated.");
    defaultSampleSize = u32be(bytes, offset);
    offset += 4;
  }
  if (flags & 0x20) {
    requireBoxBytes(box, offset + 4, "The MP4 fragment track header is truncated.");
    offset += 4;
  }
  return {
    baseDataOffset,
    defaultBaseIsMoof: (flags & 0x20000) !== 0,
    defaultSampleDuration,
    defaultSampleSize,
    trackId,
  };
}

function parseDecodeTime(bytes: Uint8Array, box: Mp4Box): number | null {
  if (box.contentStart + 8 > box.end) return null;
  const version = bytes[box.contentStart] ?? 0;
  const offset = box.contentStart + 4;
  if (version === 1) {
    if (offset + 8 > box.end) return null;
    return u64be(bytes, offset);
  }
  if (offset + 4 > box.end) return null;
  return u32be(bytes, offset);
}

function signed32be(bytes: Uint8Array, offset: number): number {
  const value = u32be(bytes, offset);
  return value >= 0x80000000 ? value - 0x100000000 : value;
}

function saturatingAdd(left: number, right: number): number {
  const value = left + right;
  return Number.isSafeInteger(value) ? value : Number.MAX_SAFE_INTEGER;
}

interface RunSampleContext {
  readonly defaultSampleDuration: number | null;
  readonly defaultSampleSize: number | null;
  readonly flags: number;
  readonly hasSampleDuration: boolean;
  readonly hasSampleSize: boolean;
  readonly offset: number;
  readonly sampleCount: number;
}

function sumRunSamples(
  bytes: Uint8Array,
  context: RunSampleContext,
): Pick<FragmentRun, "durationTicks" | "sizeBytes"> {
  let offset = context.offset;
  let durationComplete = true;
  let sizeComplete = true;
  let durationTicks = 0;
  let sizeBytes = 0;
  for (let sample = 0; sample < context.sampleCount; sample += 1) {
    let duration = context.defaultSampleDuration;
    if (context.hasSampleDuration) {
      duration = u32be(bytes, offset);
      offset += 4;
    }
    let size = context.defaultSampleSize;
    if (context.hasSampleSize) {
      size = u32be(bytes, offset);
      offset += 4;
    }
    if (context.flags & 0x400) offset += 4;
    if (context.flags & 0x800) offset += 4;
    if (duration === null) durationComplete = false;
    else durationTicks = saturatingAdd(durationTicks, duration);
    if (size === null) sizeComplete = false;
    else sizeBytes = saturatingAdd(sizeBytes, size);
  }
  return {
    durationTicks: durationComplete ? durationTicks : null,
    sizeBytes: sizeComplete ? sizeBytes : null,
  };
}

function parseRun(
  bytes: Uint8Array,
  box: Mp4Box,
  defaultSampleDuration: number | null,
  defaultSampleSize: number | null,
): FragmentRun {
  const flags = fullBoxFlags(bytes, box);
  if (box.contentStart + 8 > box.end) {
    throw corrupt("The MP4 fragment sample table is truncated.");
  }
  const sampleCount = u32be(bytes, box.contentStart + 4);
  if (sampleCount > maximumFragmentSamples) {
    throw unsupported("The MP4 fragment contains too many samples to inspect safely.");
  }
  let offset = box.contentStart + 8;
  let dataOffset: number | null = null;
  if (flags & 0x1) {
    requireBoxBytes(box, offset + 4, "The MP4 fragment sample table is truncated.");
    dataOffset = signed32be(bytes, offset);
    offset += 4;
  }
  if (flags & 0x4) {
    requireBoxBytes(box, offset + 4, "The MP4 fragment sample table is truncated.");
    offset += 4;
  }
  const hasSampleDuration = (flags & 0x100) !== 0;
  const hasSampleSize = (flags & 0x200) !== 0;
  const entryBytes =
    (hasSampleDuration ? 4 : 0) +
    (hasSampleSize ? 4 : 0) +
    ((flags & 0x400) !== 0 ? 4 : 0) +
    ((flags & 0x800) !== 0 ? 4 : 0);
  requireBoxBytes(
    box,
    offset + sampleCount * entryBytes,
    "The MP4 fragment sample table is truncated.",
  );
  if (!hasSampleDuration && !hasSampleSize) {
    return {
      dataOffset,
      durationTicks: defaultSampleDuration === null ? null : sampleCount * defaultSampleDuration,
      sizeBytes: defaultSampleSize === null ? null : sampleCount * defaultSampleSize,
    };
  }
  return {
    dataOffset,
    ...sumRunSamples(bytes, {
      defaultSampleDuration,
      defaultSampleSize,
      flags,
      hasSampleDuration,
      hasSampleSize,
      offset,
      sampleCount,
    }),
  };
}

function rangeWithinMedia(start: number, end: number, ranges: readonly MediaDataRange[]): boolean {
  return ranges.some((range) => start >= range.start && end <= range.end);
}

interface FragmentInspectionContext {
  readonly budget: Mp4BoxBudget;
  readonly decodeEndByTrack: Map<number, number>;
  readonly mediaDataRanges: readonly MediaDataRange[];
  readonly timings: ReadonlyMap<number, FragmentTrackTiming>;
}

interface RunDataInspection {
  readonly complete: boolean;
  readonly contiguousDataEnd: number | null;
  readonly dataEnd: number | null;
}

function inspectRunData(
  parsed: FragmentRun,
  baseDataOffset: number | null,
  contiguousDataEnd: number | null,
  mediaDataRanges: readonly MediaDataRange[],
): RunDataInspection {
  if (parsed.sizeBytes === null) {
    return { complete: false, contiguousDataEnd, dataEnd: null };
  }
  if (parsed.sizeBytes === 0) {
    return { complete: true, contiguousDataEnd, dataEnd: null };
  }
  if (baseDataOffset === null) {
    return { complete: false, contiguousDataEnd, dataEnd: null };
  }
  const start =
    parsed.dataOffset !== null
      ? baseDataOffset + parsed.dataOffset
      : (contiguousDataEnd ?? baseDataOffset);
  const end = start + parsed.sizeBytes;
  const complete =
    Number.isSafeInteger(start) &&
    Number.isSafeInteger(end) &&
    start >= 0 &&
    rangeWithinMedia(start, end, mediaDataRanges);
  return { complete, contiguousDataEnd: end, dataEnd: end };
}

function fragmentDecodeTime(
  bytes: Uint8Array,
  children: readonly Mp4Box[],
  trackId: number,
  decodeEndByTrack: ReadonlyMap<number, number>,
): number {
  const decodeTimeBox = children.find((box) => box.type === "tfdt");
  const explicitDecodeTime = decodeTimeBox ? parseDecodeTime(bytes, decodeTimeBox) : null;
  return explicitDecodeTime ?? decodeEndByTrack.get(trackId) ?? 0;
}

function resolveBaseDataOffset(
  header: TrackFragmentHeader,
  fragmentOffset: number,
  trackFragmentIndex: number,
  implicitBaseDataOffset: number | null,
): number | null {
  if (header.baseDataOffset !== null) return header.baseDataOffset;
  if (header.defaultBaseIsMoof || trackFragmentIndex === 0) return fragmentOffset;
  return implicitBaseDataOffset;
}

interface TrackFragmentInspection {
  readonly implicitBaseDataOffset: number | null;
  readonly mediaDataComplete: boolean;
}

function inspectTrackFragment(
  fragment: MovieFragment,
  trackFragment: Mp4Box,
  trackFragmentIndex: number,
  inheritedBaseDataOffset: number | null,
  context: FragmentInspectionContext,
): TrackFragmentInspection {
  const children = mp4BoxesIn(
    fragment.bytes,
    trackFragment.contentStart,
    trackFragment.end,
    context.budget,
  );
  const headerBox = children.find((box) => box.type === "tfhd");
  const header = headerBox ? parseTrackFragmentHeader(fragment.bytes, headerBox) : null;
  if (!header) {
    return { implicitBaseDataOffset: inheritedBaseDataOffset, mediaDataComplete: false };
  }
  const timing = context.timings.get(header.trackId);
  const decodeTime = fragmentDecodeTime(
    fragment.bytes,
    children,
    header.trackId,
    context.decodeEndByTrack,
  );
  const defaultSampleDuration = header.defaultSampleDuration ?? timing?.defaultSampleDuration ?? 0;
  const defaultSampleSize = header.defaultSampleSize ?? timing?.defaultSampleSize ?? null;
  const baseDataOffset = resolveBaseDataOffset(
    header,
    fragment.offset,
    trackFragmentIndex,
    inheritedBaseDataOffset,
  );
  let mediaDataComplete = true;
  let durationTicks = 0;
  let durationComplete = true;
  let contiguousDataEnd: number | null = null;
  let trackFragmentDataEnd: number | null = null;
  for (const run of children.filter((box) => box.type === "trun")) {
    const parsed = parseRun(
      fragment.bytes,
      run,
      defaultSampleDuration > 0 ? defaultSampleDuration : null,
      defaultSampleSize,
    );
    if (parsed.durationTicks === null) durationComplete = false;
    else durationTicks = saturatingAdd(durationTicks, parsed.durationTicks);
    const data = inspectRunData(parsed, baseDataOffset, contiguousDataEnd, context.mediaDataRanges);
    mediaDataComplete = data.complete && mediaDataComplete;
    contiguousDataEnd = data.contiguousDataEnd;
    if (data.dataEnd !== null) {
      trackFragmentDataEnd = Math.max(trackFragmentDataEnd ?? 0, data.dataEnd);
    }
  }
  const implicitBaseDataOffset = trackFragmentDataEnd ?? inheritedBaseDataOffset;
  if (timing && durationComplete) {
    context.decodeEndByTrack.set(
      header.trackId,
      Math.max(context.decodeEndByTrack.get(header.trackId) ?? 0, decodeTime + durationTicks),
    );
  }
  return { implicitBaseDataOffset, mediaDataComplete };
}

function inspectFragment(
  fragment: MovieFragment,
  timings: ReadonlyMap<number, FragmentTrackTiming>,
  decodeEndByTrack: Map<number, number>,
  mediaDataRanges: readonly MediaDataRange[],
): boolean {
  let mediaDataComplete = true;
  const budget: Mp4BoxBudget = { count: 0 };
  const movieFragment = mp4BoxesIn(fragment.bytes, 0, fragment.bytes.length, budget);
  const trackFragments = movieFragment.filter((box) => box.type === "traf");
  const context = { budget, decodeEndByTrack, mediaDataRanges, timings };
  let implicitBaseDataOffset: number | null = null;
  for (const [trackFragmentIndex, trackFragment] of trackFragments.entries()) {
    const inspected = inspectTrackFragment(
      fragment,
      trackFragment,
      trackFragmentIndex,
      implicitBaseDataOffset,
      context,
    );
    implicitBaseDataOffset = inspected.implicitBaseDataOffset;
    mediaDataComplete = inspected.mediaDataComplete && mediaDataComplete;
  }
  return mediaDataComplete;
}

export function inspectFragmentedMedia(
  fragments: readonly MovieFragment[],
  tracks: readonly FragmentTrackTiming[],
  mediaDataRanges: readonly MediaDataRange[],
): FragmentedMediaInspection {
  const timings = new Map(tracks.map((track) => [track.trackId, track]));
  const decodeEndByTrack = new Map<number, number>();
  let mediaDataComplete = true;
  for (const fragment of fragments) {
    mediaDataComplete =
      inspectFragment(fragment, timings, decodeEndByTrack, mediaDataRanges) && mediaDataComplete;
  }
  let durationSeconds: number | null = null;
  for (const track of tracks) {
    const decodeEnd = decodeEndByTrack.get(track.trackId);
    if (!decodeEnd || track.timescale <= 0) continue;
    const seconds = decodeEnd / track.timescale;
    durationSeconds = Math.max(durationSeconds ?? 0, seconds);
  }
  return {
    durationSeconds: durationSeconds && durationSeconds > 0 ? durationSeconds : null,
    mediaDataComplete,
  };
}
