import { NextRequest, NextResponse } from "next/server";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import fs from "fs/promises";
import path from "path";

export const preferredRegion = "sin1";

const ALLOWED_BUCKETS = new Set(["cert", "sign"]);

function getS3Client(): S3Client | null {
  if (
    !process.env.AWS_ENDPOINT_URL_S3 ||
    !process.env.AWS_ACCESS_KEY_ID ||
    !process.env.AWS_SECRET_ACCESS_KEY
  ) {
    return null;
  }
  return new S3Client({
    region: process.env.AWS_REGION || "ap-southeast-1",
    endpoint: process.env.AWS_ENDPOINT_URL_S3,
    forcePathStyle: true,
    credentials: {
      accessKeyId: process.env.AWS_ACCESS_KEY_ID,
      secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
    },
  });
}

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const bucket = String(formData.get("bucket") || "");
    const rawFileName = String(formData.get("fileName") || "");
    const file = formData.get("file");

    if (!ALLOWED_BUCKETS.has(bucket)) {
      return NextResponse.json(
        { error: { message: `Bucket "${bucket}" is not allowed` } },
        { status: 400 }
      );
    }

    if (!file || !(file instanceof File)) {
      return NextResponse.json(
        { error: { message: "Missing file upload" } },
        { status: 400 }
      );
    }

    const safeFileName = path
      .basename(rawFileName || file.name)
      .replace(/[^a-zA-Z0-9._-]/g, "_");
    if (!safeFileName) {
      return NextResponse.json(
        { error: { message: "Invalid file name" } },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const contentType = file.type || "application/octet-stream";

    const s3 = getS3Client();
    if (s3) {
      // Upload to Neon Object Storage (works on Vercel & local)
      await s3.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: safeFileName,
          Body: buffer,
          ContentType: contentType,
          CacheControl: "public, max-age=31536000, immutable",
        })
      );

      // Serve via same-origin cached API route to avoid any browser CORS issues with pdf-lib
      const publicUrl = `/api/storage/${bucket}/${safeFileName}`;
      return NextResponse.json({
        data: { path: safeFileName, publicUrl, storage: "neon" },
        error: null,
      });
    }

    // Fallback to local public/ directory when S3 env vars are not configured
    const targetDir = path.join(process.cwd(), "public", bucket);
    await fs.mkdir(targetDir, { recursive: true });
    const targetPath = path.join(targetDir, safeFileName);
    await fs.writeFile(targetPath, buffer);

    return NextResponse.json({
      data: { path: safeFileName, publicUrl: `/${bucket}/${safeFileName}`, storage: "local" },
      error: null,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[/api/upload] Error:", message);
    return NextResponse.json(
      { data: null, error: { message } },
      { status: 500 }
    );
  }
}
