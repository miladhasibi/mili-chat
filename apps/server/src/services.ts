import { CreateBucketCommand, HeadBucketCommand, S3Client } from "@aws-sdk/client-s3";
import { connect, migrate } from "@mili/database";
import { bucket, config } from "./config.ts";

export const db = connect(config.PGHOST, config.POSTGRES_PASSWORD);
export const storage = new S3Client({
  region: "us-east-1",
  endpoint: config.STORAGE_ENDPOINT,
  forcePathStyle: true,
  credentials: { accessKeyId: config.RUSTFS_ACCESS_KEY, secretAccessKey: config.RUSTFS_SECRET_KEY },
});
function checkBucket() {
  return storage.send(new HeadBucketCommand({ Bucket: bucket }));
}
export async function initialize() {
  await migrate(db);
  try {
    await checkBucket();
  } catch (error) {
    if (!(error instanceof Error && error.name === "NotFound")) throw error;
    await storage.send(new CreateBucketCommand({ Bucket: bucket }));
  }
}
export async function healthy() {
  await Promise.all([db.$client.query("select 1"), checkBucket()]);
}
