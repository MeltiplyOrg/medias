import {
  ascii,
  boundedPrefetchingReader,
  corrupt,
  readExact,
  type InspectedMedia,
  type RangeReader,
  u16be,
  u16le,
  u24le,
  u32be,
  u32le,
} from "./media-inspection";

type ImageDimensions = Pick<InspectedMedia, "height" | "width">;

type AcceptedImageType = "image/jpeg" | "image/png" | "image/webp";

const imageInspectionWindowBytes = 256 * 1024;
const jpegMarkerChunkBytes = 4 * 1024;
const jpegTailChunkBytes = 256 * 1024;

const startOfFrameMarkers = new Set([
  0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf,
]);

function standaloneJpegMarker(marker: number): boolean {
  return marker === 0x01 || (marker >= 0xd0 && marker <= 0xd9);
}

async function nextJpegMarker(
  reader: RangeReader,
  size: number,
  start: number,
): Promise<{ readonly marker: number; readonly offset: number } | null> {
  let offset = start;
  let sawPrefix = false;
  while (offset < size) {
    const chunk = await readExact(reader, offset, Math.min(jpegMarkerChunkBytes, size - offset));
    for (let index = 0; index < chunk.length; index += 1) {
      const byte = chunk[index] ?? 0;
      if (!sawPrefix) {
        if (byte === 0xff) sawPrefix = true;
        continue;
      }
      if (byte === 0xff) continue;
      return { marker: byte, offset: offset + index + 1 };
    }
    offset += chunk.length;
  }
  return null;
}

async function jpegFrameDimensions(
  reader: RangeReader,
  offset: number,
  length: number,
  marker: number,
): Promise<ImageDimensions | null> {
  if (!startOfFrameMarkers.has(marker)) return null;
  if (length < 7) throw corrupt("The JPEG image has an invalid frame header.");
  const frame = await readExact(reader, offset, 7);
  const height = u16be(frame, 3);
  const width = u16be(frame, 5);
  if (width > 0 && height > 0) return { height, width };
  throw corrupt("The JPEG image has invalid dimensions.");
}

async function jpegEndMarkerOffset(
  reader: RangeReader,
  size: number,
  start: number,
): Promise<number | null> {
  if (start + 2 > size) return null;
  const firstTwo = await readExact(reader, start, 2);
  if (firstTwo[0] === 0xff && firstTwo[1] === 0xd9) return start;
  let end = size;
  while (end > start + 1) {
    const chunkStart = Math.max(start, end - jpegTailChunkBytes);
    const chunkEnd = Math.min(size, end + 1);
    const chunk = await readExact(reader, chunkStart, chunkEnd - chunkStart);
    for (let index = chunk.length - 2; index >= 0; index -= 1) {
      if (chunk[index] === 0xff && chunk[index + 1] === 0xd9) {
        return chunkStart + index;
      }
    }
    end = chunkStart;
  }
  return null;
}

async function inspectJpeg(reader: RangeReader, size: number): Promise<ImageDimensions> {
  if (size < 4) throw corrupt("The stored object is not a JPEG image.");
  const start = await readExact(reader, 0, 2);
  if (start[0] !== 0xff || start[1] !== 0xd8) {
    throw corrupt("The stored object is not a JPEG image.");
  }
  let dimensions: ImageDimensions | null = null;
  let scanStart: number | null = null;
  let offset = 2;
  while (offset + 4 <= size) {
    const found = await nextJpegMarker(reader, size, offset);
    if (!found) break;
    offset = found.offset;
    if (standaloneJpegMarker(found.marker)) continue;
    if (offset + 2 > size) break;
    const length = u16be(await readExact(reader, offset, 2), 0);
    if (length < 2 || offset + length > size) {
      throw corrupt("The JPEG image has a truncated metadata segment.");
    }
    dimensions ??= await jpegFrameDimensions(reader, offset, length, found.marker);
    if (found.marker === 0xda) {
      scanStart = offset + length;
      break;
    }
    offset += length;
  }
  if (!dimensions) throw corrupt("The JPEG dimensions could not be inspected.");
  const endMarker = scanStart === null ? null : await jpegEndMarkerOffset(reader, size, scanStart);
  if (scanStart === null || endMarker === null || endMarker === scanStart) {
    throw corrupt("The JPEG image data is truncated or missing.");
  }
  return dimensions;
}

async function inspectPng(reader: RangeReader, size: number): Promise<ImageDimensions> {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (size < 33) throw corrupt("The stored object is not a PNG image.");
  const header = await readExact(reader, 0, 24);
  if (!signature.every((byte, index) => header[index] === byte) || ascii(header, 12) !== "IHDR") {
    throw corrupt("The stored object is not a PNG image.");
  }
  if (u32be(header, 8) !== 13) throw corrupt("The PNG image has an invalid header.");
  let offset = 8;
  let compressedBytes = 0;
  let complete = false;
  while (offset + 12 <= size) {
    const chunk = await readExact(reader, offset, 8);
    const length = u32be(chunk, 0);
    const type = ascii(chunk, 4);
    const end = offset + 12 + length;
    if (end > size) throw corrupt("The PNG image has a truncated chunk.");
    if (type === "IDAT") compressedBytes += length;
    if (type === "IEND") {
      if (length !== 0 || end !== size) {
        throw corrupt("The PNG image has invalid trailing data.");
      }
      complete = true;
      break;
    }
    offset = end;
  }
  if (!complete || compressedBytes === 0) {
    throw corrupt("The PNG image data is truncated or missing.");
  }
  const width = u32be(header, 16);
  const height = u32be(header, 20);
  if (width < 1 || height < 1) throw corrupt("The PNG image has invalid dimensions.");
  return { height, width };
}

function parseWebpDimensions(type: string, payload: Uint8Array): ImageDimensions {
  if (type === "VP8X") {
    if (payload.length < 10) throw corrupt("The WebP image is truncated.");
    return {
      height: u24le(payload, 7) + 1,
      width: u24le(payload, 4) + 1,
    };
  }
  if (type === "VP8 ") {
    if (payload.length < 10 || payload[3] !== 0x9d || payload[4] !== 0x01 || payload[5] !== 0x2a) {
      throw corrupt("The lossy WebP image is truncated or invalid.");
    }
    return {
      height: u16le(payload, 8) & 0x3fff,
      width: u16le(payload, 6) & 0x3fff,
    };
  }
  if (type === "VP8L") {
    if (payload.length < 5 || payload[0] !== 0x2f) {
      throw corrupt("The lossless WebP image is truncated or invalid.");
    }
    const bits =
      (payload[1] ?? 0) |
      ((payload[2] ?? 0) << 8) |
      ((payload[3] ?? 0) << 16) |
      ((payload[4] ?? 0) << 24);
    return {
      height: ((bits >>> 14) & 0x3fff) + 1,
      width: (bits & 0x3fff) + 1,
    };
  }
  throw corrupt("The WebP image uses an unsupported feature layout.");
}

const minimumWebpChunkLengths = new Map<string, number>([
  ["VP8X", 10],
  ["VP8 ", 10],
  ["VP8L", 5],
]);

const webpImageChunkTypes = new Set(["VP8 ", "VP8L", "ANMF"]);

function validateWebpChunkHeader(type: string, length: number): void {
  const minimum = minimumWebpChunkLengths.get(type);
  if (minimum !== undefined && length < minimum) {
    throw corrupt("The WebP image has a truncated image header.");
  }
}

async function inspectWebp(reader: RangeReader, size: number): Promise<ImageDimensions> {
  if (size < 20) throw corrupt("The stored object is not a WebP image.");
  const header = await readExact(reader, 0, 12);
  if (ascii(header, 0) !== "RIFF" || ascii(header, 8) !== "WEBP") {
    throw corrupt("The stored object is not a WebP image.");
  }
  if (u32le(header, 4) + 8 !== size) {
    throw corrupt("The WebP image is truncated or has invalid trailing data.");
  }
  let offset = 12;
  let imageBytes = 0;
  let dimensions: ImageDimensions | null = null;
  while (offset + 8 <= size) {
    const chunk = await readExact(reader, offset, 8);
    const type = ascii(chunk, 0);
    const length = u32le(chunk, 4);
    const end = offset + 8 + length + (length % 2);
    if (end > size) throw corrupt("The WebP image has a truncated chunk.");
    validateWebpChunkHeader(type, length);
    if (offset === 12) {
      const payload = await readExact(reader, offset + 8, Math.min(10, length));
      dimensions = parseWebpDimensions(type, payload);
    }
    if (webpImageChunkTypes.has(type) && length > 0) {
      imageBytes += length;
    }
    offset = end;
  }
  if (offset !== size || imageBytes === 0 || !dimensions) {
    throw corrupt("The WebP image data is truncated or missing.");
  }
  return dimensions;
}

function detectedImageType(bytes: Uint8Array): AcceptedImageType | null {
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xd8) return "image/jpeg";
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }
  if (bytes.length >= 12 && ascii(bytes, 0) === "RIFF" && ascii(bytes, 8) === "WEBP") {
    return "image/webp";
  }
  return null;
}

export async function inspectImage(
  reader: RangeReader,
  size: number,
  declaredContentType: AcceptedImageType,
): Promise<ImageDimensions> {
  const buffered = boundedPrefetchingReader(reader, { windowBytes: imageInspectionWindowBytes });
  const signature = await readExact(buffered, 0, Math.min(12, size));
  const detected = detectedImageType(signature);
  if (detected !== declaredContentType) {
    throw corrupt(`The stored object does not match the declared ${declaredContentType} type.`);
  }
  if (detected === "image/jpeg") return inspectJpeg(buffered, size);
  if (detected === "image/png") return inspectPng(buffered, size);
  return inspectWebp(buffered, size);
}
