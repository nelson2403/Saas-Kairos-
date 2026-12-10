import "server-only";

/**
 * Cliente HTTP mínimo da Z-API (WhatsApp hospedado). Só roda no servidor:
 * token e Client-Token nunca vão para o navegador. Erros devolvem mensagens
 * sem dados sensíveis.
 */
/** clientToken: token de segurança da conta (painel antigo da Z-API); opcional. */
export type ZapiConfig = { instanceId: string; token: string; clientToken: string | null };

export class ZapiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

const base = (c: ZapiConfig) => `https://api.z-api.io/instances/${encodeURIComponent(c.instanceId)}/token/${encodeURIComponent(c.token)}`;

async function call<T>(cfg: ZapiConfig, path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${base(cfg)}${path}`, {
      method: init.method ?? "GET",
      headers: { "content-type": "application/json", ...(cfg.clientToken ? { "Client-Token": cfg.clientToken } : {}) },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: AbortSignal.timeout(20_000),
      cache: "no-store",
    });
  } catch {
    throw new ZapiError("Não foi possível falar com a Z-API (sem resposta).");
  }
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    if (res.status === 401 || res.status === 403) {
      throw new ZapiError("A Z-API recusou as credenciais. Confira o ID e o token da instância (e o Client-Token, se a sua conta exigir).", res.status);
    }
    if (res.status === 404) throw new ZapiError("Instância não encontrada na Z-API. Confira o ID e o token.", 404);
    const msg = typeof data.error === "string" ? data.error : typeof data.message === "string" ? data.message : "";
    throw new ZapiError(`A Z-API respondeu com erro (${res.status})${msg ? `: ${msg.slice(0, 120)}` : ""}.`, res.status);
  }
  return data as T;
}

/** Conectado ao WhatsApp? (também serve para conferir as credenciais) */
export async function status(cfg: ZapiConfig): Promise<{ connected: boolean }> {
  const r = await call<{ connected?: boolean }>(cfg, "/status");
  return { connected: r.connected === true };
}

/** QR Code para conectar (data URL). Nunca é gravado. */
export async function qrCode(cfg: ZapiConfig): Promise<{ qr: string | null; connected: boolean }> {
  const r = await call<{ value?: string; connected?: boolean }>(cfg, "/qr-code/image");
  if (r.connected === true && !r.value) return { qr: null, connected: true };
  if (!r.value) return { qr: null, connected: false };
  return { qr: r.value.startsWith("data:") ? r.value : `data:image/png;base64,${r.value}`, connected: false };
}

export async function disconnect(cfg: ZapiConfig) {
  await call(cfg, "/disconnect");
}

/** Aponta o aviso de mensagens recebidas (usado para o "SAIR") para o Kairós. */
export async function setReceivedWebhook(cfg: ZapiConfig, url: string) {
  await call(cfg, "/update-webhook-received", { method: "PUT", body: { value: url } });
}

export async function sendText(cfg: ZapiConfig, phone: string, message: string): Promise<{ id: string | null }> {
  const r = await call<{ messageId?: string; zaapId?: string; id?: string }>(cfg, "/send-text", {
    method: "POST",
    body: { phone, message },
  });
  return { id: r.messageId ?? r.zaapId ?? r.id ?? null };
}
