import { ApiFailure } from "./errors";

/** Enforce the byte ceiling while reading, including chunked and misdeclared bodies. */
export async function readBoundedJson(
  request: Request,
  maxBytes = 65_536,
): Promise<unknown> {
  const tooLarge = () =>
    new ApiFailure(413, "PAYLOAD_TOO_LARGE", "Request exceeds 64 KiB.");
  const declaredLength = Number(request.headers.get("content-length"));
  if (declaredLength > maxBytes) throw tooLarge();
  const reader = request.body?.getReader();
  if (!reader)
    throw new ApiFailure(422, "VALIDATION_ERROR", "Invalid JSON body.");
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) {
        await reader.cancel();
        throw tooLarge();
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new ApiFailure(422, "VALIDATION_ERROR", "Invalid JSON body.");
  }
}
