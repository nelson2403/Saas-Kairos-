import type { Metadata } from "next";
import { Suspense } from "react";
import { CreditCard, MessageCircle } from "lucide-react";
import { PageHeader, SectionSkeleton } from "@/components/layout/page-header";
import { Badge, Card, CardDescription, CardTitle } from "@/components/ui/card";
import { EmptyState, Table, Td, Th } from "@/components/ui/table";
import { MESSAGE_KIND, MESSAGE_STATUS, ORDER_VARIABLES } from "@/modules/whatsapp/domain";
import { getWhatsappOverview } from "@/modules/whatsapp/service";
import { formatDateTime } from "@/modules/promotions/domain";
import { Preferences, RetryButton, ServerForm, TestMessage, WhatsappConnection } from "./whatsapp-panel";

export const metadata: Metadata = { title: "Integrações" };

export default function IntegrationsPage() {
  return (
    <>
      <PageHeader title="Integrações" description="Serviços externos conectados ao Kairós. Credenciais ficam criptografadas no servidor." />
      <Suspense fallback={<SectionSkeleton lines={6} />}>
        <Content />
      </Suspense>
    </>
  );
}

const STATUS = {
  not_configured: { label: "Não configurado", tone: "neutral" },
  configured: { label: "Aguardando conexão", tone: "warning" },
  connected: { label: "Conectado", tone: "success" },
  disconnected: { label: "Desconectado", tone: "danger" },
  error: { label: "Com erro", tone: "danger" },
} as const;

const maskPhone = (p: string | null) => (p ? `(${p.slice(2, 4)}) •••••-${p.slice(-4)}` : "—");

async function Content() {
  const wa = await getWhatsappOverview();
  const status = STATUS[wa.status];

  return (
    <div className="space-y-4">
      <Card>
        <div className="flex flex-wrap items-center gap-3">
          <CardTitle className="flex items-center gap-2">
            <MessageCircle className="size-5" aria-hidden /> WhatsApp
          </CardTitle>
          <Badge tone={status.tone}>{status.label}</Badge>
        </div>
        <CardDescription className="mb-5 mt-1">
          <strong className="font-medium text-foreground">Sem servidor (como está hoje):</strong> no pedido, o botão “Enviar confirmação no WhatsApp”
          abre a conversa com o cliente já com a mensagem escrita; na promoção, cada cliente autorizado tem um botão “Enviar”. Alguém da loja
          confere e toca em enviar.
          <span className="mt-2 block">
            <strong className="font-medium text-foreground">Automático (opcional):</strong> com uma instância da Z-API conectada abaixo, as
            confirmações saem sozinhas e as promoções são enviadas em lote. Funciona como o WhatsApp Web: o celular da loja precisa ficar com
            internet, e a conexão pode cair e precisar ser refeita (lendo o QR Code de novo).
          </span>
        </CardDescription>

        {!wa.encryptionReady && (
          <p className="mb-4 rounded-md border border-warning/40 bg-warning/5 p-3 text-sm">
            Falta a variável <code>INTEGRATIONS_ENCRYPTION_KEY</code> no servidor (Vercel). Sem ela as credenciais não podem ser guardadas.
          </p>
        )}
        {!wa.siteUrlReady && (
          <p className="mb-4 rounded-md border border-warning/40 bg-warning/5 p-3 text-sm">
            Falta a variável <code>NEXT_PUBLIC_SITE_URL</code> com o endereço https do site (usada no aviso de conexão e nos links das mensagens).
          </p>
        )}

        {!wa.canManage ? (
          <p className="text-sm text-muted-foreground">Somente o proprietário ou um administrador altera a conexão.</p>
        ) : wa.hasAccount ? (
          <WhatsappConnection status={wa.status} lastError={wa.lastError} lastCheckedAt={wa.lastCheckedAt} instanceId={wa.settings.instance_id ?? ""} />
        ) : (
          <ServerForm disabled={!wa.encryptionReady || !wa.siteUrlReady} />
        )}
      </Card>

      {wa.canManage && (
        <Card>
          <CardTitle>Texto das mensagens</CardTitle>
          <CardDescription className="mb-4 mt-1">
            Usado no botão do pedido e no envio automático. Variáveis: {ORDER_VARIABLES.map(([v, d]) => `${v} (${d})`).join(", ")}.
          </CardDescription>
          <Preferences settings={wa.settings} />
        </Card>
      )}

      {wa.canManage && wa.status === "connected" && (
        <Card>
          <CardTitle className="mb-4">Mensagem de teste</CardTitle>
          <TestMessage />
        </Card>
      )}

      <Card>
        <CardTitle className="mb-3">Últimas mensagens</CardTitle>
        {wa.messages.length === 0 ? (
          <EmptyState title="Nenhuma mensagem ainda." />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Quando</Th>
                <Th>Tipo</Th>
                <Th>Para</Th>
                <Th>Situação</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {wa.messages.map((m) => (
                <tr key={m.id}>
                  <Td className="whitespace-nowrap text-sm">{formatDateTime(m.sent_at ?? m.created_at)}</Td>
                  <Td className="text-sm">
                    {MESSAGE_KIND[m.kind] ?? m.kind}
                    {m.order && ` · pedido ${m.order.number}`}
                    {m.promotion && ` · ${m.promotion.name}`}
                  </Td>
                  <Td className="whitespace-nowrap text-sm tabular-nums">{maskPhone(m.phone)}</Td>
                  <Td>
                    <Badge tone={MESSAGE_STATUS[m.status]?.tone ?? "neutral"}>{MESSAGE_STATUS[m.status]?.label ?? m.status}</Badge>
                    {m.error && <p className="mt-1 text-xs text-muted-foreground">{m.error}</p>}
                  </Td>
                  <Td>{m.status === "failed" && m.phone && <RetryButton id={m.id} />}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      <Card>
        <div className="flex flex-wrap items-center gap-3">
          <CardTitle className="flex items-center gap-2">
            <CreditCard className="size-5" aria-hidden /> Pagamento online (Asaas)
          </CardTitle>
          <Badge>Fase 8 · não iniciada</Badge>
        </div>
        <CardDescription className="mt-1">
          Pix e cartão com confirmação automática. Depende de uma conta Asaas (sandbox para testes). Até lá, o pagamento é combinado e
          registrado no painel.
        </CardDescription>
      </Card>
    </div>
  );
}
