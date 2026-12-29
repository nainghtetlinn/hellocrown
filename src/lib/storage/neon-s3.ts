import {
  DeleteObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import type { ObjectStorage, PutObjectInput, StoredObject } from "./types";

type NeonS3Config = {
  bucket: string;
  endpoint: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
};

function readNeonS3Config(): NeonS3Config {
  const bucket = process.env.S3_BUCKET?.trim();
  const endpoint = process.env.AWS_ENDPOINT_URL_S3?.trim().replace(/\/+$/, "");
  const region = process.env.AWS_REGION?.trim();
  const accessKeyId = process.env.AWS_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY?.trim();

  const missing: string[] = [];
  if (!bucket) missing.push("S3_BUCKET");
  if (!endpoint) missing.push("AWS_ENDPOINT_URL_S3");
  if (!region) missing.push("AWS_REGION");
  if (!accessKeyId) missing.push("AWS_ACCESS_KEY_ID");
  if (!secretAccessKey) missing.push("AWS_SECRET_ACCESS_KEY");

  if (missing.length > 0) {
    throw new Error(
      `Missing Neon Object Storage environment variables: ${missing.join(", ")}`,
    );
  }

  return {
    bucket: bucket!,
    endpoint: endpoint!,
    region: region!,
    accessKeyId: accessKeyId!,
    secretAccessKey: secretAccessKey!,
  };
}

function encodeObjectKey(key: string): string {
  return key
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

export function createNeonS3Storage(config: NeonS3Config): ObjectStorage {
  const client = new S3Client({
    region: config.region,
    endpoint: config.endpoint,
    forcePathStyle: true,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
  });

  const baseEndpoint = config.endpoint.replace(/\/+$/, "");

  const getPublicUrl = (key: string): string =>
    `${baseEndpoint}/${encodeURIComponent(config.bucket)}/${encodeObjectKey(key)}`;

  return {
    getPublicUrl,
    async put(input: PutObjectInput): Promise<StoredObject> {
      await client.send(
        new PutObjectCommand({
          Bucket: config.bucket,
          Key: input.key,
          Body: input.body,
          ContentType: input.contentType,
          CacheControl: "public, max-age=31536000, immutable",
        }),
      );
      return {
        key: input.key,
        url: getPublicUrl(input.key),
      };
    },
    async delete(key: string): Promise<void> {
      await client.send(
        new DeleteObjectCommand({
          Bucket: config.bucket,
          Key: key,
        }),
      );
    },
  };
}

let cachedStorage: ObjectStorage | null = null;

export function getObjectStorage(): ObjectStorage {
  if (!cachedStorage) {
    cachedStorage = createNeonS3Storage(readNeonS3Config());
  }
  return cachedStorage;
}

export async function deleteStorageObjectsBestEffort(
  storage: ObjectStorage,
  keys: readonly string[],
  context: string,
): Promise<void> {
  const uniqueKeys = Array.from(new Set(keys.filter((key) => key.length > 0)));
  if (uniqueKeys.length === 0) return;

  const results = await Promise.allSettled(
    uniqueKeys.map((key) => storage.delete(key)),
  );

  for (let index = 0; index < results.length; index += 1) {
    const result = results[index];
    if (result.status === "rejected") {
      console.error(
        `Best-effort storage cleanup failed (${context}, key=${uniqueKeys[index]}):`,
        result.reason,
      );
    }
  }
}
