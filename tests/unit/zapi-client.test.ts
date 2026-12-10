import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const zapi = await import("@/lib/integrations/zapi");

const cfg = { channelId: "01A26102DE247072AB113B7F7D6C34E8", secretKey: "sk_live_teste123456" };

function mockFetch(status: number, body: unknown) {
  const fn = vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }));
  vi.stubGlobal("fetch", fn);
  return fn;
}

afterEach(() => vi.unstubAllGlobals());

describe("cliente Z-API Omni", () => {
  it("envia texto pelo canal com a Secret Key como Bearer", async () => {
    const fn = mockFetch(200, { messageId: "01A0C92D0C957FE98B73C8BA0CACF741" });
    const r = await zapi.sendText(cfg, "5511987654321", "Olá");
    expect(r.id).toBe("01A0C92D0C957FE98B73C8BA0CACF741");
    const [url, init] = fn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.omni.z-api.io/v1/channels/01A26102DE247072AB113B7F7D6C34E8/messages");
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer sk_live_teste123456");
    expect(JSON.parse(String(init.body))).toEqual({ recipient: { identifier: "5511987654321" }, content: { type: "TEXT", body: { message: "Olá" } } });
  });

  it("QR Code: base64 vira data URL; conectado não tem QR; formato estranho é recusado", async () => {
    const b64 = "iVBORw0KGgo".repeat(20);
    const fn = mockFetch(200, { qrcode: b64, connected: false });
    expect(await zapi.qrCode(cfg)).toEqual({ qr: `data:image/png;base64,${b64}`, connected: false });
    expect((fn.mock.calls[0] as unknown as [string])[0]).toMatch(/\/zapi\/qr-code\/image$/);
    mockFetch(200, { qrcode: "data:image/png;base64,abc" });
    expect((await zapi.qrCode(cfg)).qr).toBe("data:image/png;base64,abc");
    mockFetch(200, { connected: true });
    expect(await zapi.qrCode(cfg)).toEqual({ qr: null, connected: true });
    expect(zapi.toQrImage("javascript:alert(1)")).toBeNull();
  });

  it("erros conhecidos viram mensagens claras, sem expor a chave", async () => {
    mockFetch(401, { error: "Authorization invalid", message: "x" });
    await expect(zapi.status(cfg)).rejects.toThrow(/recusou a Chave de API/);
    mockFetch(422, { error: { status: 424, errors: [{ code: "307", name: "NEED_SIGN_ZAPI", description: "assine" }] } });
    await expect(zapi.qrCode(cfg)).rejects.toThrow(/assinatura ativa/);
    mockFetch(422, { code: "BUSINESS_RULE_VIOLATION", subCode: "CHANNEL_DISCONNECTED", message: "Channel is disconnected" });
    const err = await zapi.sendText(cfg, "5511987654321", "x").catch((e: Error) => e);
    expect(String(err)).toMatch(/desconectado/);
    expect(String(err)).not.toContain("sk_live");
  });

  it("status lê connected", async () => {
    mockFetch(200, { connected: true });
    expect(await zapi.status(cfg)).toEqual({ connected: true });
    mockFetch(200, { connected: false });
    expect(await zapi.status(cfg)).toEqual({ connected: false });
  });
});
