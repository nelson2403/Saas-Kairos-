import "server-only";

/**
 * Cliente HTTP mínimo da Evolution API (v2). Só roda no servidor: a API key
 * nunca vai para o navegador. Erros devolvem mensagens sem dados sensíveis.
 */
export type EvolutionConfig = { baseUrl: string; apiKey: string; instance: string };
export type ConnectionState = "open" | "connecting" | "close" | "unknown";

export class EvolutionError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

export const WEBHOOK_EVENTS = ["CONNECTION_UPDATE", "MESSAGES_UPSERT"];

async function call<T>(cfg: Pick<EvolutionConfig, "baseUrl" | "apiKey">, path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${cfg.baseUrl.replace(/\/+$/, "")}${path}`, {
      method: init.method ?? "GET",
      headers: { apikey: cfg.apiKey, "content-type": "application/json" },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: AbortSignal.timeout(20_000),
      cache: "no-store",
    });
  } catch {
    throw new EvolutionError("Não foi possível falar com o servidor do WhatsApp (sem resposta).");
  }
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    // resposta não-JSON
  }
  if (!res.ok) {
    if (res.status === 401 || res.status === 403) {
      const msg = JSON.stringify(data ?? "");
      if (/already in use/i.test(msg)) throw new EvolutionError("already-exists", res.status);
      throw new EvolutionError("O servidor do WhatsApp recusou a chave de acesso (API key).", res.status);
    }
    if (res.status === 404) throw new EvolutionError("Instância ou endereço não encontrado no servidor do WhatsApp.", 404);
    throw new EvolutionError(`O servidor do WhatsApp respondeu com erro (${res.status}).`, res.status);
  }
  return data as T;
}

/** Confere endereço e chave. */
export async function ping(cfg: Pick<EvolutionConfig, "baseUrl" | "apiKey">) {
  await call(cfg, "/instance/fetchInstances");
}

/** Cria a instância (se ainda não existir) e aponta o webhook para o Kairós. */
export async function ensureInstance(cfg: EvolutionConfig, webhookUrl: string) {
  try {
    await call(cfg, "/instance/create", {
      method: "POST",
      body: { instanceName: cfg.instance, integration: "WHATSAPP-BAILEYS", qrcode: false },
    });
  } catch (e) {
    if (!(e instanceof EvolutionError && e.message === "already-exists")) throw e;
  }
  await call(cfg, `/webhook/set/${encodeURIComponent(cfg.instance)}`, {
    method: "POST",
    body: { webhook: { enabled: true, url: webhookUrl, byEvents: false, base64: false, events: WEBHOOK_EVENTS } },
  });
}

/** QR Code para conectar (data URL). Nunca é gravado. */
export async function connect(cfg: EvolutionConfig): Promise<{ qr: string | null; pairingCode: string | null }> {
  const r = await call<{ base64?: string; pairingCode?: string | null }>(cfg, `/instance/connect/${encodeURIComponent(cfg.instance)}`);
  const qr = typeof r?.base64 === "string" && r.base64.startsWith("data:image/") ? r.base64 : null;
  return { qr, pairingCode: r?.pairingCode ?? null };
}

export async function connectionState(cfg: EvolutionConfig): Promise<ConnectionState> {
  const r = await call<{ instance?: { state?: string } }>(cfg, `/instance/connectionState/${encodeURIComponent(cfg.instance)}`);
  const s = r?.instance?.state;
  return s === "open" || s === "connecting" || s === "close" ? s : "unknown";
}

export async function logout(cfg: EvolutionConfig) {
  await call(cfg, `/instance/logout/${encodeURIComponent(cfg.instance)}`, { method: "DELETE" });
}

export async function sendText(cfg: EvolutionConfig, number: string, text: string): Promise<{ id: string | null }> {
  const r = await call<{ key?: { id?: string } }>(cfg, `/message/sendText/${encodeURIComponent(cfg.instance)}`, {
    method: "POST",
    body: { number, text },
  });
  return { id: r?.key?.id ?? null };
}
