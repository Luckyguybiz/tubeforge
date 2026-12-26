// @vitest-environment node
import { describe, it, expect, vi, afterEach } from "vitest";

const { mockLookup } = vi.hoisted(() => ({
  mockLookup: vi.fn(),
}));

vi.mock("node:dns/promises", () => ({
  lookup: (...args: unknown[]) => mockLookup(...args),
}));

import { isSafeExternalHttpsUrl, assertPublicUrl, fetchPublicUrl } from "@/lib/ssrf";

describe("SSRF protection (src/lib/ssrf.ts)", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.unstubAllGlobals();
  });

  it("accepts valid public https URLs", () => {
    expect(isSafeExternalHttpsUrl("https://hooks.example.com/webhook")).toBe(
      "https://hooks.example.com/webhook",
    );
    expect(isSafeExternalHttpsUrl("https://cdn.myvideo.io:8443/v/1.mp4")).toBe(
      "https://cdn.myvideo.io:8443/v/1.mp4",
    );
  });

  it.each([
    "http://hooks.example.com/webhook",
    "https://localhost/admin",
    "https://sub.localhost/admin",
    "https://127.0.0.1/secret",
    "https://127.1/secret",
    "https://169.254.169.254/latest/meta-data/",
    "https://10.0.0.1/internal",
    "https://172.16.0.5/internal",
    "https://192.168.1.10/internal",
    "https://[::1]/secret",
    "https://service.internal/api",
    "https://printer.local/status",
    "https://intranet/api",
    "https://user:pass@hooks.example.com/cb",
    "file:///etc/passwd",
    "javascript:alert(1)",
  ])("blocks unsafe URL %s", (badUrl) => {
    expect(isSafeExternalHttpsUrl(badUrl)).toBeNull();
  });

  it("blocks domains whose DNS resolves to private/loopback IP", async () => {
    mockLookup.mockResolvedValueOnce([{ address: "127.0.0.1", family: 4 }]);
    await expect(assertPublicUrl("https://rebind.attacker.dev/hook")).rejects.toThrow(
      /non-public IP/i,
    );
  });

  it("blocks redirects from a public host to an internal address", async () => {
    mockLookup.mockResolvedValueOnce([{ address: "93.184.216.34", family: 4 }]);
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(
        new Response(null, {
          status: 302,
          headers: { location: "http://169.254.169.254/latest/meta-data/" },
        }),
      ),
    );

    await expect(
      fetchPublicUrl("https://public-cdn.org/video.mp4", { method: "GET" }, 5000),
    ).rejects.toThrow(/Unsafe URL/i);
  });
});
