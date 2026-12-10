import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader, SectionSkeleton } from "@/components/layout/page-header";
import { Card } from "@/components/ui/card";
import { CategoryManager } from "@/components/catalog/category-manager";
import { requireMembership } from "@/lib/auth/dal";
import { canManageCatalog, categoryPaths, listCategories } from "@/modules/inventory/service";
import { deleteCategoryAction, saveCategoryAction } from "../actions";

export const metadata: Metadata = { title: "Categorias de matérias-primas" };

export default function RawMaterialCategoriesPage() {
  return (
    <>
      <PageHeader title="Categorias de matérias-primas" description="Organizam os insumos (ex.: Ceras, Essências, Pavios, Embalagens)." />
      <Card>
        <Suspense fallback={<SectionSkeleton />}>
          <Categories />
        </Suspense>
      </Card>
    </>
  );
}

async function Categories() {
  const { role } = await requireMembership();
  const categories = categoryPaths(await listCategories("raw_material"));
  return (
    <CategoryManager
      categories={categories}
      canEdit={canManageCatalog(role)}
      saveAction={saveCategoryAction}
      deleteAction={deleteCategoryAction}
      itemsLabel="As matérias-primas"
    />
  );
}
