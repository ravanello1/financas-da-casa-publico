import "server-only";

import { timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";

export class UploadError extends Error {
  constructor(
    public readonly code: string,
    public readonly status: number,
  ) {
    super(code);
  }
}

export function assertSameOrigin(request: NextRequest): void {
  const origin = request.headers.get("origin");
  if (!origin || origin !== request.nextUrl.origin) {
    throw new UploadError("ORIGIN_NOT_ALLOWED", 403);
  }
}

export async function readCsvUpload(
  request: NextRequest,
  expectedMonthId: string,
): Promise<{ csvText: string; filename: string; fileHash: string | null }> {
  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > 150_000) {
    throw new UploadError("FILE_TOO_LARGE", 413);
  }

  // Bound streamed bodies too: Content-Length can be omitted or untrustworthy.
  if (!request.body) throw new UploadError("INVALID_FILE", 400);
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 150_000) {
        await reader.cancel();
        throw new UploadError("FILE_TOO_LARGE", 413);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const boundedBody = Buffer.concat(chunks);
  let data: FormData;
  try {
    data = await new Response(boundedBody, {
      headers: { "Content-Type": request.headers.get("content-type") ?? "" },
    }).formData();
  } catch {
    throw new UploadError("INVALID_FILE", 400);
  }
  if (data.get("monthId") !== expectedMonthId) {
    throw new UploadError("INVALID_MONTH", 400);
  }

  const upload = data.get("file");
  if (!upload || typeof upload === "string" || !upload.name.toLowerCase().endsWith(".csv")) {
    throw new UploadError("INVALID_FILE", 400);
  }
  if (upload.size === 0 || upload.size > 100_000) {
    throw new UploadError("FILE_TOO_LARGE", 413);
  }

  let csvText: string;
  try {
    csvText = new TextDecoder("utf-8", { fatal: true }).decode(await upload.arrayBuffer());
  } catch {
    throw new UploadError("INVALID_ENCODING", 400);
  }
  if (csvText.includes("\0")) {
    throw new UploadError("INVALID_FILE", 400);
  }

  const filename = upload.name.replace(/[^\p{L}\p{N}._ -]/gu, "_").slice(0, 120);
  const fileHash = data.get("fileHash");
  if (fileHash !== null && (typeof fileHash !== "string" || !/^[a-f0-9]{64}$/i.test(fileHash))) {
    throw new UploadError("INVALID_HASH", 400);
  }

  return { csvText, filename, fileHash: fileHash as string | null };
}

export function hashesMatch(first: string, second: string): boolean {
  if (!/^[a-f0-9]{64}$/i.test(first) || !/^[a-f0-9]{64}$/i.test(second)) return false;
  return timingSafeEqual(Buffer.from(first, "hex"), Buffer.from(second, "hex"));
}
