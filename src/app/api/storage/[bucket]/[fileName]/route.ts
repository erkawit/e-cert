import { NextRequest, NextResponse } from "next/server";
import { S3Client, GetObjectCommand } from "@aws-sdk/client-s3";
import fs from "fs/promises";
import path from "path";

const ALLOWED_BUCKETS = new Set(["cert", "sign"]);

function guessContentType(fileName: string): string {
  const ext = path.extname(fileName).toLowerCase();
  if (ext === ".png") return "image/png";
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  if (ext === ".webp") return "image/webp";
  if (ext === ".gif") return "image/gif";
  if (ext === ".svg") return "image/svg+xml";
  return "application/octet-stream";
}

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

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ bucket: string; fileName: string }> }
) {
  const { bucket, fileName } = await context.params;

  if (!ALLOWED_BUCKETS.has(bucket)) {
    return NextResponse.json({ error: "Invalid bucket" }, { status: 400 });
  }

  const safeFileName = path.basename(fileName);
  const s3 = getS3Client();

  if (s3) {
    try {
      const obj = await s3.send(
        new GetObjectCommand({
          Bucket: bucket,
          Key: safeFileName,
        })
      );
      if (obj.Body) {
        const bytes = await obj.Body.transformToByteArray();
        return new NextResponse(Buffer.from(bytes), {
          status: 200,
          headers: {
            "Content-Type": obj.ContentType || guessContentType(safeFileName),
            "Cache-Control": "public, max-age=31536000, immutable",
          },
        });
      }
    } catch {
      // Fall through to local public/ fallback if object not in Neon Object Storage
    }
  }

  try {
    const localPath = path.join(process.cwd(), "public", bucket, safeFileName);
    const bytes = await fs.readFile(localPath);
    return new NextResponse(bytes, {
      status: 200,
      headers: {
        "Content-Type": guessContentType(safeFileName),
        "Cache-Control": "public, max-age=86400",
      },
    });
  } catch {
    return NextResponse.json({ error: "File not found" }, { status: 404 });
  }
}
