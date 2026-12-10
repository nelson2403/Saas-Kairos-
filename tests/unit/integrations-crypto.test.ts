import { randomBytes } from "node:crypto";
import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

let crypto: typeof import("@/lib/integrations/crypto");

beforeAll(async () => {
  process.env.INTEGRATIONS_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  crypto = await import("@/lib/integrations/crypto");
});

describe("criptografia de credenciais", () => {
  it("cifra e decifra; texto cifrado não contém o segredo e muda a cada vez", () => {
    const a = crypto.seal("chave-super-secreta");
    const b = crypto.seal("chave-super-secreta");
    expect(a.ciphertext).not.toContain("secreta");
    expect(a.ciphertext).not.toBe(b.ciphertext);
    expect(crypto.open(a)).toBe("chave-super-secreta");
  });

  it("recusa dado adulterado", () => {
    const s = crypto.seal("abc");
    const tampered = { ...s, ciphertext: Buffer.from("xyz").toString("base64") };
    expect(() => crypto.open(tampered)).toThrow();
  });

  it("comparação de token", () => {
    expect(crypto.safeEqual("abc", "abc")).toBe(true);
    expect(crypto.safeEqual("abc", "abd")).toBe(false);
    expect(crypto.safeEqual("abc", "abcd")).toBe(false);
  });
});
