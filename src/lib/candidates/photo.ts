export const MAX_CANDIDATE_PHOTO_BYTES = 5 * 1024 * 1024;

export const ALLOWED_CANDIDATE_PHOTO_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export type CandidatePhotoMimeType =
  (typeof ALLOWED_CANDIDATE_PHOTO_MIME_TYPES)[number];

export const CANDIDATE_PHOTO_ACCEPT =
  ALLOWED_CANDIDATE_PHOTO_MIME_TYPES.join(",");

export type CandidatePhotoInput = {
  body: Uint8Array;
  contentType: string;
};

export type ValidatedCandidatePhoto = {
  body: Uint8Array;
  contentType: CandidatePhotoMimeType;
  extension: "jpg" | "png" | "webp";
};

const MIME_TO_EXTENSION: Record<
  CandidatePhotoMimeType,
  "jpg" | "png" | "webp"
> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

function normalizeMimeType(raw: string): string {
  return raw.split(";")[0]?.trim().toLowerCase() ?? "";
}

function isAllowedMimeType(value: string): value is CandidatePhotoMimeType {
  return (ALLOWED_CANDIDATE_PHOTO_MIME_TYPES as readonly string[]).includes(
    value,
  );
}

function hasJpegSignature(bytes: Uint8Array): boolean {
  return (
    bytes.byteLength >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  );
}

function hasPngSignature(bytes: Uint8Array): boolean {
  return (
    bytes.byteLength >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  );
}

function hasWebpSignature(bytes: Uint8Array): boolean {
  return (
    bytes.byteLength >= 12 &&
    bytes[0] === 0x52 && // R
    bytes[1] === 0x49 && // I
    bytes[2] === 0x46 && // F
    bytes[3] === 0x46 && // F
    bytes[8] === 0x57 && // W
    bytes[9] === 0x45 && // E
    bytes[10] === 0x42 && // B
    bytes[11] === 0x50 // P
  );
}

function matchesSignature(
  bytes: Uint8Array,
  mimeType: CandidatePhotoMimeType,
): boolean {
  switch (mimeType) {
    case "image/jpeg":
      return hasJpegSignature(bytes);
    case "image/png":
      return hasPngSignature(bytes);
    case "image/webp":
      return hasWebpSignature(bytes);
  }
}

export class CandidatePhotoValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CandidatePhotoValidationError";
  }
}

export function validateCandidatePhotoMetadata(input: {
  size: number;
  contentType: string;
}): { contentType: CandidatePhotoMimeType; extension: "jpg" | "png" | "webp" } {
  if (input.size === 0) {
    throw new CandidatePhotoValidationError("Candidate photo is empty");
  }

  if (input.size > MAX_CANDIDATE_PHOTO_BYTES) {
    throw new CandidatePhotoValidationError(
      "Candidate photo must be 5 MB or smaller",
    );
  }

  const normalizedMime = normalizeMimeType(
    typeof input.contentType === "string" ? input.contentType : "",
  );
  if (!isAllowedMimeType(normalizedMime)) {
    throw new CandidatePhotoValidationError(
      "Candidate photo must be a JPEG, PNG, or WebP image",
    );
  }

  return {
    contentType: normalizedMime,
    extension: MIME_TO_EXTENSION[normalizedMime],
  };
}

export function validateCandidatePhoto(
  input: CandidatePhotoInput | null | undefined,
): ValidatedCandidatePhoto {
  if (!input || !(input.body instanceof Uint8Array)) {
    throw new CandidatePhotoValidationError("Candidate photo is required");
  }

  const { contentType, extension } = validateCandidatePhotoMetadata({
    size: input.body.byteLength,
    contentType: input.contentType,
  });

  if (!matchesSignature(input.body, contentType)) {
    throw new CandidatePhotoValidationError(
      "Candidate photo content does not match the declared JPEG, PNG, or WebP format",
    );
  }

  return {
    body: input.body,
    contentType,
    extension,
  };
}
