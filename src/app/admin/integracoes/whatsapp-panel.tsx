"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, LogOut, QrCode, RefreshCw, RotateCcw, Save, Send, Server, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FieldError, Input, Textarea } from "@/components/ui/input";
import { DEFAULT_ORDER_TEMPLATE } from "@/modules/whatsapp/domain";
import type { WhatsappSettings, WhatsappStatus } from "@/modules/whatsapp/service";
import {
  connectAction,
  disconnectAction,
  refreshStatusAction,
  removeServerAction,
  retryMessageAction,
  savePreferencesAction,
  saveServerAction,
  sendTestAction,
} from "./actions";

type Feedback = { ok: boolean; text: string } | null;

function FeedbackLine({ feedback }: { feedback: Feedback }) {
  if (!feedback) return null;
  return feedback.ok ? <p className="text-sm text-success">{feedback.text}</p> : <FieldError message={feedback.text} />;
}

/** Credenciais da Z-API (guardadas criptografadas; nunca voltam para o navegador). */
export function ServerForm({ disabled }: { disabled: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<Feedback>(null);

  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        setErrors({});
        setFeedback(null);
        start(async () => {
          const r = await saveServerAction({ instance_id: f.get("instance_id"), token: f.get("token"), client_token: f.get("client_token") });
          if (!r.ok) {
            setErrors(r.fieldErrors ?? {});
            setFeedback(r.error ? { ok: false, text: r.error } : null);
            return;
          }
          setFeedback({ ok: true, text: r.message ?? "Conta salva." });
          router.refresh();
        });
      }}
    >
      <p className="text-sm text-muted-foreground">
        Para o envio automático, conecte uma instância da <strong>Z-API</strong> (z-api.io). No painel da Z-API, copie o{" "}
        <strong>ID da instância</strong> e o <strong>token</strong> (ícones de copiar na linha da conexão). O Client-Token só é necessário em
        contas antigas que o exigem. O Kairós confere os dados e configura sozinho o aviso de respostas (para o “SAIR”).
      </p>
      <fieldset disabled={disabled || pending} className="grid gap-4 md:grid-cols-3">
        <Field label="ID da instância" htmlFor="instance_id" error={errors.instance_id}>
          <Input id="instance_id" name="instance_id" autoComplete="off" spellCheck={false} />
        </Field>
        <Field label="Token da instância" htmlFor="token" error={errors.token} hint="Guardado criptografado.">
          <Input id="token" name="token" type="password" autoComplete="off" />
        </Field>
        <Field label="Client-Token (opcional)" htmlFor="client_token" error={errors.client_token} hint="Deixe em branco se a sua conta não tiver.">
          <Input id="client_token" name="client_token" type="password" autoComplete="off" />
        </Field>
      </fieldset>
      <Button type="submit" disabled={disabled || pending}>
        {pending ? <Loader2 className="animate-spin" aria-hidden /> : <Server aria-hidden />}
        Conferir e salvar
      </Button>
      <FeedbackLine feedback={feedback} />
    </form>
  );
}

/** Conexão do celular: QR Code (só em memória), status, desconectar. */
export function WhatsappConnection({
  status,
  lastError,
  lastCheckedAt,
  instanceId,
}: {
  status: WhatsappStatus;
  lastError: string | null;
  lastCheckedAt: string | null;
  instanceId: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [qr, setQr] = useState<{ image: string | null; code: string | null } | null>(null);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const polls = useRef(0);

  // Enquanto o QR está na tela: confere a cada 4 s se o celular conectou e
  // renova a imagem a cada ~16 s (o QR da Z-API expira rápido). Para após ~2 min.
  const showingQr = qr !== null;
  useEffect(() => {
    if (!showingQr) return;
    polls.current = 0;
    const timer = setInterval(async () => {
      polls.current += 1;
      const r = await refreshStatusAction();
      if (r.ok && r.data.status === "connected") {
        setQr(null);
        setFeedback({ ok: true, text: "WhatsApp conectado!" });
        router.refresh();
      } else if (polls.current >= 30) {
        setQr(null);
        setFeedback({ ok: false, text: "O QR Code expirou. Clique em conectar para gerar outro." });
      } else if (polls.current % 4 === 0) {
        const next = await connectAction();
        if (next.ok && !next.data.connected && next.data.qr) setQr({ image: next.data.qr, code: null });
      }
    }, 4000);
    return () => clearInterval(timer);
  }, [showingQr, router]);

  function run(fn: () => Promise<{ ok: boolean; message?: string; error?: string }>) {
    setFeedback(null);
    start(async () => {
      const r = await fn();
      setFeedback({ ok: r.ok, text: r.ok ? (r.message ?? "Feito.") : (r.error ?? "Não foi possível concluir.") });
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Z-API · instância <span className="text-foreground">{instanceId.slice(0, 6)}…</span>
        {lastCheckedAt && ` · conferido em ${new Date(lastCheckedAt).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}`}
      </p>
      {lastError && status !== "connected" && <p className="text-sm text-danger">Último erro: {lastError}</p>}

      {qr && (
        <div className="flex flex-col items-center gap-3 rounded-md border border-border p-4 text-center">
          {qr.image ? (
            // QR Code vem do servidor como data URL; não é gravado em lugar nenhum
            // eslint-disable-next-line @next/next/no-img-element
            <img src={qr.image} alt="QR Code para conectar o WhatsApp" className="size-64" />
          ) : (
            <p className="text-sm">A Z-API ainda não devolveu o QR Code. Aguarde alguns segundos.</p>
          )}
          {qr.code && (
            <p className="text-sm">
              Ou use o código de pareamento: <strong className="font-mono tracking-widest">{qr.code}</strong>
            </p>
          )}
          <p className="max-w-sm text-sm text-muted-foreground">
            No celular da loja: WhatsApp → Configurações → Dispositivos conectados → Conectar dispositivo, e aponte para o código.
          </p>
          <p className="flex items-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="size-3 animate-spin" aria-hidden /> Aguardando a leitura…
          </p>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {status !== "connected" && (
          <Button
            type="button"
            disabled={pending}
            onClick={() => {
              setFeedback(null);
              start(async () => {
                const r = await connectAction();
                if (!r.ok) return setFeedback({ ok: false, text: r.error ?? "Não foi possível gerar o QR Code." });
                if (r.data.connected) {
                  setFeedback({ ok: true, text: "Este número já está conectado." });
                  router.refresh();
                } else setQr({ image: r.data.qr, code: r.data.pairingCode });
              });
            }}
          >
            {pending ? <Loader2 className="animate-spin" aria-hidden /> : <QrCode aria-hidden />}
            Conectar com QR Code
          </Button>
        )}
        <Button type="button" variant="outline" disabled={pending} onClick={() => run(async () => {
          const r = await refreshStatusAction();
          return r.ok ? { ok: true, message: r.data.status === "connected" ? "Conectado." : "Não está conectado." } : r;
        })}>
          <RefreshCw aria-hidden /> Verificar conexão
        </Button>
        {status === "connected" && (
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={() => window.confirm("Desconectar o WhatsApp da loja? As mensagens param até conectar de novo.") && run(disconnectAction)}
          >
            <LogOut aria-hidden /> Desconectar
          </Button>
        )}
        <Button
          type="button"
          variant="ghost"
          disabled={pending}
          onClick={() => window.confirm("Remover a conta da Z-API e apagar as credenciais guardadas?") && run(removeServerAction)}
        >
          <Trash2 aria-hidden /> Remover conta
        </Button>
      </div>
      <FeedbackLine feedback={feedback} />
    </div>
  );
}

export function Preferences({ settings }: { settings: WhatsappSettings }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [template, setTemplate] = useState(settings.order_template);

  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        setErrors({});
        setFeedback(null);
        start(async () => {
          const r = await savePreferencesAction({
            order_message_enabled: f.get("order_message_enabled") === "on",
            promotions_enabled: f.get("promotions_enabled") === "on",
            order_template: template,
          });
          if (!r.ok) {
            setErrors(r.fieldErrors ?? {});
            setFeedback(r.error ? { ok: false, text: r.error } : null);
            return;
          }
          setFeedback({ ok: true, text: r.message ?? "Salvo." });
          router.refresh();
        });
      }}
    >
      <fieldset disabled={pending} className="space-y-3">
        <label className="flex items-center gap-3 text-sm">
          <input type="checkbox" name="order_message_enabled" defaultChecked={settings.order_message_enabled} className="size-4 accent-tinta" />
          Envio automático: mandar a confirmação a cada pedido da loja (precisa do servidor conectado)
        </label>
        <label className="flex items-center gap-3 text-sm">
          <input type="checkbox" name="promotions_enabled" defaultChecked={settings.promotions_enabled} className="size-4 accent-tinta" />
          Envio automático: permitir divulgar promoções em lote (precisa do servidor conectado)
        </label>
        <Field label="Mensagem de confirmação do pedido" htmlFor="order_template" error={errors.order_template}>
          <Textarea id="order_template" rows={12} maxLength={2000} value={template} onChange={(e) => setTemplate(e.target.value)} className="font-mono text-[13px]" />
        </Field>
      </fieldset>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? <Loader2 className="animate-spin" aria-hidden /> : <Save aria-hidden />}
          Salvar
        </Button>
        <Button type="button" variant="ghost" disabled={pending} onClick={() => setTemplate(DEFAULT_ORDER_TEMPLATE)}>
          <RotateCcw aria-hidden /> Texto padrão
        </Button>
      </div>
      <FeedbackLine feedback={feedback} />
    </form>
  );
}

export function TestMessage() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [feedback, setFeedback] = useState<Feedback>(null);
  return (
    <form
      noValidate
      className="grid gap-4 md:grid-cols-[1fr_2fr_auto] md:items-end"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        setFeedback(null);
        start(async () => {
          const r = await sendTestAction({ phone: f.get("phone"), body: f.get("body") });
          setFeedback({ ok: r.ok, text: r.ok ? (r.message ?? "Enviada.") : (r.error ?? "Não foi enviada.") });
          router.refresh();
        });
      }}
    >
      <Field label="WhatsApp (com DDD)" htmlFor="test-phone">
        <Input id="test-phone" name="phone" type="tel" inputMode="tel" maxLength={20} placeholder="(11) 98765-4321" />
      </Field>
      <Field label="Mensagem" htmlFor="test-body">
        <Input id="test-body" name="body" maxLength={1000} defaultValue="Teste do Kairós: WhatsApp da loja conectado." />
      </Field>
      <Button type="submit" disabled={pending}>
        {pending ? <Loader2 className="animate-spin" aria-hidden /> : <Send aria-hidden />}
        Enviar teste
      </Button>
      <div className="md:col-span-3">
        <FeedbackLine feedback={feedback} />
      </div>
    </form>
  );
}

export function RetryButton({ id }: { id: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div>
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await retryMessageAction(id);
            setError(r.ok ? null : (r.error ?? "Falhou de novo."));
            router.refresh();
          })
        }
      >
        {pending ? <Loader2 className="animate-spin" aria-hidden /> : <RotateCcw aria-hidden />}
        Reenviar
      </Button>
      {error && <p className="mt-1 text-xs text-danger">{error}</p>}
    </div>
  );
}
