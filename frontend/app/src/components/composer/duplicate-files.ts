type FileFingerprint = Pick<File, "lastModified" | "name" | "size" | "type">;

export function sameFileFingerprint(left: FileFingerprint, right: FileFingerprint): boolean {
  return (
    left.lastModified === right.lastModified &&
    left.name === right.name &&
    left.size === right.size &&
    left.type === right.type
  );
}

interface DuplicateFilePartition<T> {
  duplicates: T[];
  unique: T[];
}

export function partitionDuplicateFiles<T extends FileFingerprint>(
  candidates: readonly T[],
  existing: readonly FileFingerprint[],
): DuplicateFilePartition<T> {
  const seen = [...existing];
  const duplicates: T[] = [];
  const unique: T[] = [];
  for (const candidate of candidates) {
    if (seen.some((file) => sameFileFingerprint(file, candidate))) {
      duplicates.push(candidate);
      continue;
    }
    seen.push(candidate);
    unique.push(candidate);
  }
  return { duplicates, unique };
}
