import { describe, it, expect, vi, beforeEach, type Mock } from "vitest";
import { auth } from "../../auth";
import AddressPage from "./page";

vi.mock("../../auth", () => ({ auth: vi.fn() }));

const authMock = auth as unknown as Mock;

const redirectMock = vi.fn((url: string) => {
  throw new Error(`REDIRECT:${url}`);
});
vi.mock("next/navigation", () => ({ redirect: (url: string) => redirectMock(url) }));

beforeEach(() => {
  authMock.mockReset();
  redirectMock.mockClear();
});

describe("AddressPage", () => {
  it("redirects to /sign-in when there is no session", async () => {
    authMock.mockResolvedValue(null);
    await expect(AddressPage()).rejects.toThrow("REDIRECT:/sign-in");
    expect(redirectMock).toHaveBeenCalledWith("/sign-in");
  });

  it("renders the connected address view when signed in", async () => {
    authMock.mockResolvedValue({
      user: { id: "u1", role: "customer", zoneIds: [], phone: "+919886100000" },
      expires: "2099-01-01T00:00:00.000Z",
    });

    const result = await AddressPage();

    expect(result).toBeTruthy();
    expect(redirectMock).not.toHaveBeenCalled();
  });
});
