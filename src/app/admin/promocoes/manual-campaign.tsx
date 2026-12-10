"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Check, MessageCircle } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Field, Textarea } from "@/components/ui/input";
import { formatPhone } from "@/modules/partners/domain";
import { whatsappLink } from "@/modules/store/domain";

type Member = { id: string; name: string; phone: string };

const OPT_OUT = "\n\nSe não quiser mais receber, é só responder SAIR.";

/**
 * Divulgação sem servidor: cada botão abre o WhatsApp da loja na conversa com o
 * cliente, com a mensagem escrita. Quem já foi aberto fica marcado neste aparelho.
 */
export function ManualCampaign({ promotionId, defaultMessage, audience }: { promotionId: string; defaultMessage: string; audience: Member[] }) {
  const storageKey = `kairos-promo-enviados-${promotionId}`;
  const [message, setMessage] = useState(defaultMessage);
  const [opened, setOpened] = useState<Set<string>>(new Set());

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
      // eslint-disable-next-line react-hooks/set-state-in-effect -- leitura única do aparelho após montar
      if (Array.isArray(saved)) setOpened(new Set(saved.filter((x) => typeof x === "string")));
    } catch {
      // marcação local inválida: começa do zero
    }
  }, [storageKey]);

  function mark(id: string) {
    const next = new Set(opened).add(id);
    setOpened(next);
    localStorage.setItem(storageKey, JSON.stringify([...next]));
  }

  if (!audience.length) {
    return <p className="text-sm text-muted-foreground">Nenhum cliente autorizou receber novidades pelo WhatsApp ainda (a autorização é marcada no checkout da loja ou no cadastro do cliente).</p>;
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        <strong className="text-foreground">{audience.length}</strong> cliente(s) autorizaram receber novidades pelo WhatsApp. Cada botão abre a conversa
        no WhatsApp da loja com a mensagem pronta; é só enviar. <code>{"{nome}"}</code> vira o primeiro nome do cliente.
      </p>
      <Field label="Mensagem" htmlFor="manual-message">
        <Textarea id="manual-message" rows={6} maxLength={1500} value={message} onChange={(e) => setMessage(e.target.value)} />
      </Field>
      <p className="text-xs text-muted-foreground">
        A frase “Se não quiser mais receber, é só responder SAIR.” é adicionada ao final. Se alguém responder SAIR, desmarque a autorização de WhatsApp no
        cadastro do cliente.
      </p>
      <p className="text-sm">
        {opened.size} de {audience.length} conversa(s) aberta(s) neste aparelho
      </p>
      <ul className="max-h-96 divide-y divide-border overflow-y-auto rounded-md border border-border">
        {audience.map((c) => {
          const firstName = c.name.trim().split(/\s+/)[0] ?? "";
          const href = whatsappLink(c.phone, message.replaceAll("{nome}", firstName).trim() + OPT_OUT);
          const done = opened.has(c.id);
          return (
            <li key={c.id} className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm">
              <span className="flex-1">
                <Link href={`/admin/clientes/${c.id}`} className="hover:underline">
                  {c.name}
                </Link>
                <span className="block text-xs text-muted-foreground">{formatPhone(c.phone)}</span>
              </span>
              {href && (
                <a
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => mark(c.id)}
                  className={buttonVariants({ variant: done ? "ghost" : "outline", size: "sm" })}
                >
                  {done ? <Check aria-hidden /> : <MessageCircle aria-hidden />}
                  {done ? "Aberta" : "Enviar"}
                </a>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
