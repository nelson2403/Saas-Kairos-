import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const zapi = await import("@/lib/integrations/zapi");

const cfg = { instanceId: "INST123456", token: "TOKEN123456", clientToken: "CLIENT123456" as string | null };

function mockFetch(status: number, body: unknown) {
  const fn = vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }));
  vi.stubGlobal("fetch", fn);
  return fn;
}

afterEach(() => vi.unstubAllGlobals());

describe("cliente Z-API", () => {
  it("envia texto para a instância com o Client-Token no cabeçalho", async () => {
    const fn = mockFetch(200, { zaapId: "z1", messageId: "m1" });
    const r = await zapi.sendText(cfg, "5511987654321", "Olá");
    expect(r.id).toBe("m1");
    const [url, init] = fn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.z-api.io/instances/INST123456/token/TOKEN123456/send-text");
    expect((init.headers as Record<string, string>)["Client-Token"]).toBe("CLIENT123456");
    expect(JSON.parse(String(init.body))).toEqual({ phone: "5511987654321", message: "Olá" });
  });

  it("QR Code: base64 vira data URL; conectado não tem QR", async () => {
    mockFetch(200, { value: "iVBORw0KGgo" });
    expect(await zapi.qrCode(cfg)).toEqual({ qr: "data:image/png;base64,iVBORw0KGgo", connected: false });
    mockFetch(200, { value: "data:image/png;base64,abc" });
    expect((await zapi.qrCode(cfg)).qr).toBe("data:image/png;base64,abc");
    mockFetch(200, { connected: true });
    expect(await zapi.qrCode(cfg)).toEqual({ qr: null, connected: true });
  });

  it("status e erros sem expor credenciais", async () => {
    mockFetch(200, { connected: true, error: "You are already connected." });
    expect(await zapi.status(cfg)).toEqual({ connected: true });
    mockFetch(401, { error: "unauthorized" });
    await expect(zapi.status(cfg)).rejects.toThrow(/recusou as credenciais/);
    mockFetch(400, { error: "instance not connected" });
    const err = await zapi.sendText(cfg, "5511987654321", "x").catch((e: Error) => e);
    expect(String(err)).toMatch(/instance not connected/);
    expect(String(err)).not.toContain("TOKEN123456");
  });
});

describe("Client-Token opcional", () => {
  it("sem Client-Token não envia o cabeçalho", async () => {
    const fn = mockFetch(200, { connected: true });
    await zapi.status({ ...cfg, clientToken: null });
    const [, init] = fn.mock.calls[0] as unknown as [string, RequestInit];
    expect(Object.keys(init.headers as Record<string, string>)).not.toContain("Client-Token");
  });
});
