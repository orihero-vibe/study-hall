import { S3Client, PutObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

const isDev =
  !process.env.AWS_ACCESS_KEY_ID ||
  !process.env.AWS_SECRET_ACCESS_KEY ||
  process.env.NODE_ENV === 'test';

let s3Client: S3Client | null = null;

function getClient(): S3Client {
  if (!s3Client) {
    s3Client = new S3Client({
      region: process.env.AWS_REGION ?? 'us-east-1',
      credentials: {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID!,
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY!,
      },
    });
  }
  return s3Client;
}

/**
 * Generate a pre-signed PUT URL for uploading an object.
 * Expiry: 15 minutes (900 seconds).
 */
export async function generateUploadUrl(
  bucket: string,
  key: string,
  contentType: string,
): Promise<string> {
  if (isDev) {
    return `https://mock-s3.local/${bucket}/${key}?mock=upload&contentType=${encodeURIComponent(contentType)}`;
  }

  const command = new PutObjectCommand({
    Bucket: bucket,
    Key: key,
    ContentType: contentType,
  });

  return getSignedUrl(getClient(), command, { expiresIn: 900 });
}

/**
 * Generate a pre-signed GET URL for downloading an object.
 * Expiry: 1 hour (3600 seconds).
 */
export async function generateDownloadUrl(bucket: string, key: string): Promise<string> {
  if (isDev) {
    return `https://mock-s3.local/${bucket}/${key}?mock=download`;
  }

  const command = new GetObjectCommand({
    Bucket: bucket,
    Key: key,
  });

  return getSignedUrl(getClient(), command, { expiresIn: 3600 });
}
