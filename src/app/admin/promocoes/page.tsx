import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Plus } from "lucide-react";
import { PageHeader, SectionSkeleton } from "@/components/layout/page-header";
import { buttonVariants } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { EmptyState, Table, Td, Th } from "@/components/ui/table";
import { requireMembership } from "@/lib/auth/dal";
import { canManageCatalog } from "@/modules/inventory/service";
import { PROMOTION_STATE, discountLabel, formatDateTime, promotionState } from "@/modules/promotions/domain";
import { listPromotions } from "@/modules/promotions/service";

export const metadata: Metadata = { title: "Promoções" };

export default function PromotionsPage() {
  return (
    <>
      <PageHeader title="Promoções" description="Descontos que aparecem na loja virtual, com início e fim. Podem ser divulgados no WhatsApp.">
        <Suspense>
          <NewButton />
        </Suspense>
      </PageHeader>
      <Card>
        <Suspense fallback={<SectionSkeleton />}>
          <List />
        </Suspense>
      </Card>
    </>
  );
}

async function NewButton() {
  const { role } = await requireMembership();
  if (!canManageCatalog(role)) return null;
  return (
    <Link href="/admin/promocoes/nova" className={buttonVariants()}>
      <Plus aria-hidden /> Nova promoção
    </Link>
  );
}

async function List() {
  const promotions = await listPromotions();
  if (!promotions.length) {
    return (
      <EmptyState title="Nenhuma promoção ainda.">
        Crie uma promoção para mostrar preços com desconto na loja (ex.: 15% em todas as velas até domingo).
      </EmptyState>
    );
  }
  return (
    <Table>
      <thead>
        <tr>
          <Th>Promoção</Th>
          <Th>Desconto</Th>
          <Th>Vale para</Th>
          <Th>Período</Th>
          <Th>Situação</Th>
        </tr>
      </thead>
      <tbody>
        {promotions.map((p) => {
          const state = PROMOTION_STATE[promotionState(p)];
          const scope =
            p.applies_to === "all"
              ? "Toda a loja"
              : p.applies_to === "category"
                ? (p.category?.name ?? "Categoria excluída")
                : `${p.products[0]?.count ?? 0} produto(s)`;
          return (
            <tr key={p.id}>
              <Td>
                <Link href={`/admin/promocoes/${p.id}`} className="font-medium hover:underline">
                  {p.name}
                </Link>
              </Td>
              <Td>{discountLabel(p.discount_type, p.discount_value)}</Td>
              <Td>{scope}</Td>
              <Td className="whitespace-nowrap text-sm text-muted-foreground">
                {formatDateTime(p.starts_at)}
                <br />
                {p.ends_at ? `até ${formatDateTime(p.ends_at)}` : "sem data de fim"}
              </Td>
              <Td>
                <Badge tone={state.tone}>{state.label}</Badge>
              </Td>
            </tr>
          );
        })}
      </tbody>
    </Table>
  );
}
