export interface InspectedMedia {
  readonly contentType: string;
  readonly durationSeconds: number | null;
  readonly height: number;
  readonly width: number;
}

export class MediaInspectionError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "MediaInspectionError";
  }
}

export type RangeReader = (offset: number, maximumBytes: number) => Promise<Uint8Array | null>;

export function corrupt(message: string): MediaInspectionError {
  return new MediaInspectionError("corrupt_media", message);
}

export function unsupported(message: string): MediaInspectionError {
  return new MediaInspectionError("unsupported_media", message);
}

function inspectionLimitExceeded(message: string): MediaInspectionError {
  return new MediaInspectionError("media_inspection_limit_exceeded", message);
}

export function ascii(bytes: Uint8Array, offset: number, length = 4): string {
  let value = "";
  for (let index = 0; index < length; index += 1) {
    value += String.fromCharCode(bytes[offset + index] ?? 0);
  }
  return value;
}

export function u16be(bytes: Uint8Array, offset: number): number {
  return ((bytes[offset] ?? 0) << 8) | (bytes[offset + 1] ?? 0);
}

export function u16le(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] ?? 0) | ((bytes[offset + 1] ?? 0) << 8);
}

export function u24le(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] ?? 0) | ((bytes[offset + 1] ?? 0) << 8) | ((bytes[offset + 2] ?? 0) << 16);
}

export function u32le(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset] ?? 0) |
    ((bytes[offset + 1] ?? 0) << 8) |
    ((bytes[offset + 2] ?? 0) << 16) |
    ((bytes[offset + 3] ?? 0) * 0x1000000)
  );
}

export function u32be(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset] ?? 0) * 0x1000000 +
    (((bytes[offset + 1] ?? 0) << 16) | ((bytes[offset + 2] ?? 0) << 8) | (bytes[offset + 3] ?? 0))
  );
}

export function u64be(bytes: Uint8Array, offset: number): number {
  const high = u32be(bytes, offset);
  const low = u32be(bytes, offset + 4);
  const value = high * 0x100000000 + low;
  if (!Number.isSafeInteger(value))
    throw corrupt("The media uses a box size JavaScript cannot inspect safely.");
  return value;
}

const defaultInspectionWindowBytes = 64 * 1024;
const defaultMaximumInspectionReads = 256;

export function boundedPrefetchingReader(
  reader: RangeReader,
  options: { readonly maximumReads?: number; readonly windowBytes?: number } = {},
): RangeReader {
  const windowBytes = options.windowBytes ?? defaultInspectionWindowBytes;
  const maximumReads = options.maximumReads ?? defaultMaximumInspectionReads;
  let reads = 0;
  let cacheStart = -1;
  let cache: Uint8Array | null = null;
  return async (offset, maximumBytes) => {
    if (
      maximumBytes <= windowBytes &&
      cache &&
      offset >= cacheStart &&
      offset + maximumBytes <= cacheStart + cache.length
    ) {
      const cacheOffset = offset - cacheStart;
      return cache.subarray(cacheOffset, cacheOffset + maximumBytes);
    }
    reads += 1;
    if (reads > maximumReads) {
      throw inspectionLimitExceeded("The media requires too many storage reads to inspect safely.");
    }
    if (maximumBytes > windowBytes) {
      return reader(offset, maximumBytes);
    }
    const bytes = await reader(offset, windowBytes);
    if (!bytes) {
      cache = null;
      return null;
    }
    cache = bytes;
    cacheStart = offset;
    return bytes.subarray(0, maximumBytes);
  };
}

export interface Mp4Box {
  readonly contentStart: number;
  readonly end: number;
  readonly type: string;
}

export interface Mp4BoxBudget {
  count: number;
}

const defaultMaximumMp4Boxes = 4_096;

export function mp4BoxesIn(
  bytes: Uint8Array,
  start: number,
  end: number,
  budget: Mp4BoxBudget = { count: 0 },
): Mp4Box[] {
  const boxes: Mp4Box[] = [];
  let offset = start;
  while (offset + 8 <= end) {
    budget.count += 1;
    if (budget.count > defaultMaximumMp4Boxes) {
      throw unsupported("The media metadata contains too many boxes to inspect safely.");
    }
    const size32 = u32be(bytes, offset);
    const type = ascii(bytes, offset + 4);
    let headerSize = 8;
    let size = size32;
    if (size32 === 1) {
      if (offset + 16 > end) throw corrupt(`The ${type} media box is truncated.`);
      size = u64be(bytes, offset + 8);
      headerSize = 16;
    } else if (size32 === 0) {
      size = end - offset;
    }
    if (size < headerSize || offset + size > end) {
      throw corrupt(`The ${type} media box has an invalid size.`);
    }
    boxes.push({ contentStart: offset + headerSize, end: offset + size, type });
    offset += size;
  }
  if (offset !== end) throw corrupt("The media metadata contains trailing partial data.");
  return boxes;
}

export async function readExact(
  reader: RangeReader,
  offset: number,
  length: number,
): Promise<Uint8Array> {
  if (length === 0) return new Uint8Array();
  const bytes = await reader(offset, length);
  if (!bytes || bytes.length < length) {
    throw corrupt("The stored media is truncated or unreadable.");
  }
  return bytes.length === length ? bytes : bytes.subarray(0, length);
}
