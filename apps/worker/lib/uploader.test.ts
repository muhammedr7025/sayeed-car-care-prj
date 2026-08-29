import { describe, it, expect, vi, afterEach } from "vitest";
import { putObject } from "./uploader";

function file(bytes = "photo", type = "image/jpeg") {
  return new File([bytes], "front.jpg", { type });
}

describe("putObject", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("PUTs the file's bytes to the presigned URL with its content type", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    await putObject("https://upload.example/key", file());

    expect(fetchMock).toHaveBeenCalledWith(
      "https://upload.example/key",
      expect.objectContaining({ method: "PUT", headers: { "Content-Type": "image/jpeg" } })
    );
    const body = fetchMock.mock.calls[0]![1].body as ArrayBuffer;
    expect(new TextDecoder().decode(body)).toBe("photo");
  });

  it("throws if the upload responds with a non-2xx status", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 403 })));
    await expect(putObject("https://upload.example/key", file())).rejects.toThrow(/403/);
  });
});
