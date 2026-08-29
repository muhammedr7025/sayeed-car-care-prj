"use client";

/** `File.arrayBuffer()` isn't implemented everywhere (notably some jsdom
 *  versions) — `FileReader` is the traditionally portable way to read one. */
function readFileAsArrayBuffer(file: File): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error ?? new Error("Could not read the selected file."));
    reader.readAsArrayBuffer(file);
  });
}

/** Uploads a file's bytes to a presigned URL (INF-7) — the client-side half
 *  of `media.createUploadUrl`. */
export async function putObject(uploadUrl: string, file: File): Promise<void> {
  const bytes = await readFileAsArrayBuffer(file);
  const res = await fetch(uploadUrl, { method: "PUT", body: bytes, headers: { "Content-Type": file.type } });
  if (!res.ok) throw new Error(`upload failed with status ${res.status}`);
}
