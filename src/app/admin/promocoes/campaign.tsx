"use client";

import { useRef, useState, useTransition } from "react";
import { Loader2, Pause, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FieldError, Textarea } from "@/components/ui/input";
import { queuePromotionAction, sendPromotionBatchAction } from "./actions";

type Progress = Record<string, number>;

/**
 * Divulgação no WhatsApp: coloca a mensagem na fila (uma por cliente autorizado)
 * e envia em lotes espaçados enquanto esta tela estiver aberta.
 */
export function Campaign({
  promotionId,
  defaultMessage,
  audience,
  initial,
  ready,
}: {
  promotionId: string;
  defaultMessage: string;
  audience: number;
  initial: Progress;
  ready: boolean;
}) {
  const [message, setMessage] = useState(defaultMessage);
  const [progress, setProgress] = useState<Progress>(initial);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [pending, start] = useTransition();
  const stop = useRef(false);

  const total = Object.values(progress).reduce((a, b) => a + b, 0);
  const remaining = (progress.pending ?? 0) + (progress.sending ?? 0);

  async function loop() {
    setSending(true);
    stop.current = false;
    try {
      while (!stop.current) {
        const r = await sendPromotionBatchAction(promotionId);
        setProgress(r.progress);
        if (!r.progress.pending) break;
        if (r.sent === 0 && r.failed > 0) {
          setError("O envio está falhando. Confira a conexão em Integrações → WhatsApp.");
          break;
        }
      }
    } catch {
      setError("O envio foi interrompido (conexão). Clique em continuar para retomar.");
    } finally {
      setSending(false);
    }
  }

  function queueAndSend() {
    setError(null);
    if (!window.confirm(`Enviar esta mensagem para até ${audience} cliente(s) que autorizaram o WhatsApp?`)) return;
    start(async () => {
      const r = await queuePromotionAction(promotionId, message);
      if (!r.ok) {
        setError(r.error ?? "Não foi possível preparar o envio.");
        return;
      }
      await loop();
    });
  }

  if (!ready) {
    return <p className="text-sm text-muted-foreground">Conecte o WhatsApp em Integrações para divulgar esta promoção aos clientes.</p>;
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        <strong className="text-foreground">{audience}</strong> cliente(s) autorizaram receber novidades pelo WhatsApp. Cada cliente recebe esta
        promoção uma única vez. Use <code>{"{nome}"}</code> para o primeiro nome. A instrução para sair (responder SAIR) é adicionada
        automaticamente.
      </p>
      <Field label="Mensagem" htmlFor="campaign-message">
        <Textarea id="campaign-message" rows={6} maxLength={1500} value={message} onChange={(e) => setMessage(e.target.value)} disabled={sending || pending} />
      </Field>

      {total > 0 && (
        <div className="space-y-2" aria-live="polite">
          <div className="h-2 overflow-hidden rounded-full bg-muted">
            <div className="h-full bg-success transition-all" style={{ width: `${Math.round(((total - remaining) / total) * 100)}%` }} />
          </div>
          <p className="text-sm text-muted-foreground">
            {progress.sent ?? 0} enviada(s) · {remaining} na fila · {progress.failed ?? 0} com falha · {progress.skipped ?? 0} não enviada(s)
          </p>
          {sending && <p className="text-sm">Enviando aos poucos (alguns segundos entre cada mensagem, para proteger o número). Mantenha esta tela aberta.</p>}
        </div>
      )}

      <FieldError message={error ?? undefined} />

      <div className="flex flex-wrap gap-2">
        {sending ? (
          <Button type="button" variant="outline" onClick={() => (stop.current = true)}>
            <Pause aria-hidden /> Pausar envio
          </Button>
        ) : remaining > 0 ? (
          <Button type="button" onClick={() => start(loop)} disabled={pending}>
            <Send aria-hidden /> Continuar envio ({remaining})
          </Button>
        ) : (
          <Button type="button" onClick={queueAndSend} disabled={pending || audience === 0}>
            {pending ? <Loader2 className="animate-spin" aria-hidden /> : <Send aria-hidden />}
            {total > 0 ? "Enviar para novos clientes autorizados" : "Divulgar no WhatsApp"}
          </Button>
        )}
      </div>
    </div>
  );
}
