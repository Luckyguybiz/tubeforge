// @vitest-environment node
import { describe, it, expect, vi, afterEach } from "vitest";
import type { LookupAddress } from "node:dns";

const { mockLookup, mockLookupCb } = vi.hoisted(() => ({
  mockLookup: vi.fn(),
  mockLookupCb: vi.fn(),
}));

vi.mock("node:dns/promises", () => ({
  lookup: (...args: unknown[]) => mockLookup(...args),
}));

vi.mock("node:dns", () => ({
  lookup: (...args: unknown[]) => mockLookupCb(...args),
}));

import {
  isSafeExternalHttpsUrl,
  assertPublicUrl,
  fetchPublicUrl,
  safeFetch,
  safeConnectLookup,
  getSafeDispatcher,
} from "@/lib/ssrf";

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
    "https://localhost./admin",
    "https://service.internal./api",
    "https://printer.local./status",
    "https://intranet./api",
    "https://a..b.com/x",
    "https://.example.com/x",
    "https://127.0.0.1/secret",
    "https://127.1/secret",
    "https://169.254.169.254/latest/meta-data/",
    "https://10.0.0.1/internal",
    "https://172.16.0.5/internal",
    "https://192.168.1.10/internal",
    "https://[::1]/secret",
    "https://[::ffff:127.0.0.1]/secret",
    "https://[::ffff:169.254.169.254]/latest/meta-data/",
    "https://[2002:7f00:0001::1]/secret",
    "https://[64:ff9b:1::7f00:1]/secret",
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
    const fetchSpy = vi.fn().mockResolvedValueOnce(
      new Response(null, {
        status: 302,
        headers: { location: "http://169.254.169.254/latest/meta-data/" },
      }),
    );
    vi.stubGlobal("fetch", fetchSpy);

    await expect(
      fetchPublicUrl("https://public-cdn.org/video.mp4", { method: "GET" }, 5000),
    ).rejects.toThrow(/Unsafe URL/i);
    expect(fetchSpy).toHaveBeenCalledWith(
      "https://public-cdn.org/video.mp4",
      expect.objectContaining({
        redirect: "manual",
        dispatcher: getSafeDispatcher(),
      }),
    );
  });

  it("safeFetch attaches connect-time undici dispatcher and redirect: error", async () => {
    mockLookup.mockResolvedValueOnce([{ address: "93.184.216.34", family: 4 }]);
    const fetchSpy = vi.fn().mockResolvedValueOnce(new Response("ok", { status: 200 }));
    vi.stubGlobal("fetch", fetchSpy);

    const res = await safeFetch("https://hooks.partner.org/cb", { method: "POST", body: "{}" }, 5000);
    expect(res.status).toBe(200);
    expect(fetchSpy).toHaveBeenCalledWith(
      "https://hooks.partner.org/cb",
      expect.objectContaining({
        method: "POST",
        redirect: "error",
        dispatcher: getSafeDispatcher(),
      }),
    );
  });

  it("safeConnectLookup blocks rebinding to private/loopback/6to4/NAT64 IPs with EBLOCKED", () => {
    for (const bad of [
      { address: "127.0.0.1", family: 4 },
      { address: "169.254.169.254", family: 4 },
      { address: "2002:7f00:1::1", family: 6 },
      { address: "64:ff9b:1::7f00:1", family: 6 },
    ] satisfies LookupAddress[]) {
      mockLookupCb.mockImplementationOnce(
        (_host: string, _opts: unknown, cb: (err: NodeJS.ErrnoException | null, addrs: LookupAddress[]) => void) => {
          cb(null, [bad]);
        },
      );
      let capturedErr: NodeJS.ErrnoException | null = null;
      safeConnectLookup("rebind.evil.test", { all: true }, (err) => {
        capturedErr = err;
      });
      expect(capturedErr).not.toBeNull();
      expect((capturedErr as NodeJS.ErrnoException | null)?.code).toBe("EBLOCKED");
    }
  });

  it("safeConnectLookup allows public IPs for both all:true and single-address callers", () => {
    const pub: LookupAddress[] = [{ address: "93.184.216.34", family: 4 }];
    mockLookupCb.mockImplementation(
      (_host: string, _opts: unknown, cb: (err: NodeJS.ErrnoException | null, addrs: LookupAddress[]) => void) => {
        cb(null, pub);
      },
    );

    let allResult: string | LookupAddress[] = "";
    safeConnectLookup("public.example.org", { all: true }, (err, addrs) => {
      expect(err).toBeNull();
      allResult = addrs;
    });
    expect(allResult).toEqual(pub);

    let singleAddr = "";
    let singleFamily: number | undefined;
    safeConnectLookup("public.example.org", { family: 4 }, (err, addr, fam) => {
      expect(err).toBeNull();
      singleAddr = addr as string;
      singleFamily = fam;
    });
    expect(singleAddr).toBe("93.184.216.34");
    expect(singleFamily).toBe(4);
  });
});
