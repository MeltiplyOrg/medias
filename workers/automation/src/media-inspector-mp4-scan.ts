import {
  ascii,
  boundedPrefetchingReader,
  corrupt,
  readExact,
  unsupported,
  u32be,
  u64be,
  type RangeReader,
} from "./media-inspection";
import type { MediaDataRange, MovieFragment } from "./media-inspector-mp4-fragments";

export interface ScannedMp4 {
  readonly brands: readonly string[];
  readonly fragments: readonly MovieFragment[];
  readonly majorBrand: string;
  readonly mediaDataRanges: readonly MediaDataRange[];
  readonly moov: Uint8Array;
}

const maximumMetadataBytes = 16 * 1024 * 1024;
const maximumBoxesPerContainer = 4_096;
const mp4InspectionWindowBytes = 256 * 1024;
const mp4MaximumInspectionReads = 768;

function detachBytes(bytes: Uint8Array): Uint8Array {
  return bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
    ? bytes
    : bytes.slice();
}

async function readFileTypeBox(
  reader: RangeReader,
  offset: number,
  headerSize: number,
  contentLength: number,
): Promise<{ brands: string[]; majorBrand: string }> {
  if (contentLength < 8 || contentLength > 1024 * 1024) {
    throw corrupt("The MP4 file type metadata is invalid.");
  }
  const content = await readExact(reader, offset + headerSize, contentLength);
  const majorBrand = ascii(content, 0);
  const brands = [majorBrand];
  for (let index = 8; index + 4 <= content.length; index += 4) {
    brands.push(ascii(content, index));
  }
  return { brands, majorBrand };
}

export async function scanMp4(reader: RangeReader, size: number): Promise<ScannedMp4> {
  const metadataReader = boundedPrefetchingReader(reader, {
    maximumReads: mp4MaximumInspectionReads,
    windowBytes: mp4InspectionWindowBytes,
  });
  let offset = 0;
  let majorBrand: string | null = null;
  const brands: string[] = [];
  let moov: Uint8Array | null = null;
  const fragments: MovieFragment[] = [];
  const mediaDataRanges: MediaDataRange[] = [];
  let metadataBytes = 0;
  let boxCount = 0;
  while (offset + 8 <= size) {
    boxCount += 1;
    if (boxCount > maximumBoxesPerContainer) {
      throw unsupported("The MP4 file contains too many boxes to inspect safely.");
    }
    const header = await readExact(metadataReader, offset, Math.min(16, size - offset));
    const size32 = u32be(header, 0);
    const type = ascii(header, 4);
    let headerSize = 8;
    let boxSize = size32;
    if (size32 === 1) {
      if (header.length < 16) throw corrupt(`The ${type} media box is truncated.`);
      boxSize = u64be(header, 8);
      headerSize = 16;
    } else if (size32 === 0) {
      boxSize = size - offset;
    }
    if (boxSize < headerSize || offset + boxSize > size) {
      throw corrupt(`The ${type} media box has an invalid size.`);
    }
    if (type === "ftyp") {
      const fileType = await readFileTypeBox(
        metadataReader,
        offset,
        headerSize,
        boxSize - headerSize,
      );
      majorBrand = fileType.majorBrand;
      brands.push(...fileType.brands);
    }
    if (type === "moov") {
      const contentLength = boxSize - headerSize;
      metadataBytes += contentLength;
      if (metadataBytes > maximumMetadataBytes) {
        throw unsupported("The MP4 metadata is too large to inspect safely.");
      }
      moov = detachBytes(await readExact(metadataReader, offset + headerSize, contentLength));
    }
    if (type === "moof") {
      const contentLength = boxSize - headerSize;
      metadataBytes += contentLength;
      if (metadataBytes > maximumMetadataBytes) {
        throw unsupported("The fragmented MP4 metadata is too large to inspect safely.");
      }
      fragments.push({
        bytes: detachBytes(await readExact(metadataReader, offset + headerSize, contentLength)),
        offset,
      });
    }
    if (type === "mdat" && boxSize > headerSize) {
      mediaDataRanges.push({ end: offset + boxSize, start: offset + headerSize });
    }
    offset += boxSize;
  }
  if (!majorBrand || !moov) throw corrupt("The stored object is not a complete MP4 video.");
  if (mediaDataRanges.length === 0) throw corrupt("The MP4 video contains no media data.");
  return { brands, fragments, majorBrand, mediaDataRanges, moov };
}
