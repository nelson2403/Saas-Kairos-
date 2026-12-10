import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { HeroShowcase, type ShowcaseSlide } from "@/components/store/hero-showcase";
import { ProductCard } from "@/components/store/product-card";
import { ProductRail } from "@/components/store/product-rail";
import { Reveal } from "@/components/store/reveal";
import { Scheduled } from "@/components/store/scheduled";
import { StoreLogo } from "@/components/store/storefront-chrome";
import { buttonVariants } from "@/components/ui/button";
import { getStoreCategories, getStoreProduct, getStoreProducts, getStorePromotions } from "@/modules/store/data";
import type { StoreProductCard, StorePromotion, StoreSettings } from "@/modules/store/domain";
import { productImageUrl } from "@/modules/inventory/images";
import { formatMoney } from "@/modules/inventory/domain";
import { storeAssetUrl } from "@/modules/storefront/assets";
import type { Section, Storefront } from "@/modules/storefront/schema";

/** Página inicial montada a partir das seções configuradas (publicado ou rascunho). */
export async function HomeSections({ config, settings }: { config: Storefront; settings: StoreSettings | null }) {
  const open = !!settings?.enabled;
  const sections = config.sections.filter((s) => s.visible);
  const [categories, promotions, catalog] = await Promise.all([
    getStoreCategories(),
    open ? getStorePromotions() : Promise.resolve([]),
    open ? getStoreProducts({ page: 1 }).then((r) => r.products) : Promise.resolve([] as StoreProductCard[]),
  ]);
  const slides = await showcaseSlides(catalog);
  const ctx: Ctx = { config, open, categories, catalog, slides };
  const rendered = await Promise.all(sections.map((s, i) => renderSection(s, i, ctx)));
  // promoções vigentes e notas aromáticas logo depois da primeira seção (normalmente o banner principal)
  const extras = [
    promotions.length ? <Promotions key="promocoes" promotions={promotions} /> : null,
    <AromaStrip key="aromas" slides={slides} />,
  ];
  rendered.splice(Math.min(1, rendered.length), 0, ...extras);
  return (
    <main className="space-y-20 pb-12">
      {rendered}
      {!open && <p className="mx-auto max-w-md px-4 text-center text-sm text-muted-foreground">Nossa loja online está sendo preparada com cuidado. Em breve.</p>}
    </main>
  );
}

type Ctx = {
  config: Storefront;
  open: boolean;
  categories: { id: string; name: string; parent_id: string | null }[];
  catalog: StoreProductCard[];
  slides: ShowcaseSlide[];
};

/** Produtos reais com foto para a vitrine giratória (com o aroma, quando cadastrado). */
async function showcaseSlides(catalog: StoreProductCard[]): Promise<ShowcaseSlide[]> {
  const withPhoto = catalog.filter((p) => p.image_path && p.available > 0).slice(0, 6);
  const details = await Promise.all(withPhoto.map((p) => getStoreProduct(p.slug)));
  return withPhoto.map((p, i) => ({
    id: p.id,
    slug: p.slug,
    name: p.name,
    image: productImageUrl(p.image_path!),
    price: p.price,
    original_price: p.original_price,
    category: p.category_name,
    aroma: details[i]?.aroma?.trim() || null,
  }));
}

/** Faixa que desliza com as notas aromáticas dos produtos (só aparece com 2 ou mais aromas). */
function AromaStrip({ slides }: { slides: ShowcaseSlide[] }) {
  const aromas = [...new Set(slides.map((s) => s.aroma).filter((a): a is string => !!a))];
  if (aromas.length < 2) return null;
  const loop = Array.from({ length: Math.max(2, Math.ceil(8 / aromas.length)) }, () => aromas).flat();
  const row = (hidden: boolean) => (
    <ul className="flex shrink-0 items-center gap-10 pr-10" aria-hidden={hidden || undefined}>
      {loop.map((a, i) => (
        <li key={i} className="flex items-center gap-10 whitespace-nowrap font-display text-2xl italic text-tinta/80 md:text-3xl">
          <Link href={`/produtos?q=${encodeURIComponent(a)}`} tabIndex={hidden ? -1 : undefined} className="hover:text-tinta">
            {a}
          </Link>
          <span className="text-base not-italic text-cinza-areia" aria-hidden>✦</span>
        </li>
      ))}
    </ul>
  );
  return (
    <section aria-label="Notas aromáticas" className="overflow-hidden border-y border-border bg-linho/40 py-6">
      <div className="flex w-max animate-marquee hover:[animation-play-state:paused]">
        {row(false)}
        {row(true)}
      </div>
    </section>
  );
}

const until = (iso: string | null) => (iso ? ` · até ${new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}` : "");

/** Destaque das promoções vigentes com alguns produtos em oferta. */
async function Promotions({ promotions }: { promotions: StorePromotion[] }) {
  const { products } = await getStoreProducts({ onSale: true, page: 1 });
  if (!products.length) return null;
  return (
    <section className="mx-auto max-w-6xl px-4 md:px-6" aria-labelledby="promocoes-titulo">
      <div className="rounded-lg border border-border bg-linho/60 p-6 md:p-8">
        <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Promoção</p>
        <h2 id="promocoes-titulo" className="mt-1 font-display text-3xl">
          {promotions.length === 1 ? promotions[0].name : "Promoções da semana"}
        </h2>
        <ul className="mt-3 space-y-1 text-sm text-muted-foreground">
          {promotions.map((p) => (
            <li key={p.id}>
              {promotions.length > 1 && <strong className="font-medium text-foreground">{p.name}: </strong>}
              {p.discount_type === "percent" ? `${p.discount_value}% de desconto` : `${formatMoney(p.discount_value)} de desconto`}
              {until(p.ends_at)}
              {p.description && <span className="block">{p.description}</span>}
            </li>
          ))}
        </ul>
        <div className="mt-6 grid grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-4">
          {products.slice(0, 4).map((p) => (
            <ProductCard key={p.id} product={p} />
          ))}
        </div>
        <div className="mt-8 text-center">
          <Link href="/produtos?promocao=1" className={buttonVariants({ variant: "outline" })}>
            Ver tudo em promoção
          </Link>
        </div>
      </div>
    </section>
  );
}

async function renderSection(s: Section, index: number, { config, open, categories, catalog, slides }: Ctx) {
  switch (s.type) {
    case "hero": {
      const showcase = open && slides.length > 0;
      return (
        <section key={s.id} className="relative overflow-hidden">
          {s.image_path ? (
            <>
              <Image src={storeAssetUrl(s.image_path)} alt="" fill priority={index === 0} sizes="100vw" className="object-cover" />
              <div className="absolute inset-0 bg-background/60" aria-hidden />
            </>
          ) : (
            // luz quente de vela, sem imagem
            <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_75%_40%,rgba(226,190,140,0.35),transparent_55%),radial-gradient(ellipse_at_10%_90%,rgba(211,199,184,0.55),transparent_50%)]" aria-hidden />
          )}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-b from-transparent to-background" aria-hidden />
          {/* fumaça suave subindo */}
          <div className="pointer-events-none absolute inset-0" aria-hidden>
            <span className="absolute bottom-0 left-[12%] size-40 rounded-full bg-areia/40 blur-3xl animate-smoke" />
            <span className="absolute bottom-0 left-[45%] size-52 rounded-full bg-linho/60 blur-3xl animate-smoke [animation-delay:3s]" />
            <span className="absolute bottom-0 right-[10%] size-36 rounded-full bg-areia/40 blur-3xl animate-smoke [animation-delay:6s]" />
          </div>
          <div
            className={`relative mx-auto grid max-w-6xl items-center gap-12 px-4 py-14 md:px-6 md:py-20 ${showcase ? "md:grid-cols-[1.1fr_1fr]" : ""}`}
          >
            <div className={`flex flex-col gap-6 ${showcase ? "items-center text-center md:items-start md:text-left" : "items-center text-center"}`}>
              {s.show_logo && <StoreLogo config={config} size="lg" />}
              {s.title && <h1 className="max-w-3xl font-display text-4xl leading-tight md:text-6xl">{s.title}</h1>}
              {s.subtitle && <p className="max-w-xl text-muted-foreground md:text-lg">{s.subtitle}</p>}
              {open && s.button_text && s.button_link && (
                <Link href={s.button_link} className={`${buttonVariants({ size: "lg" })} group`}>
                  {s.button_text} <ArrowRight className="transition-transform group-hover:translate-x-1" aria-hidden />
                </Link>
              )}
            </div>
            {showcase && <HeroShowcase slides={slides} />}
          </div>
        </section>
      );
    }

    case "featured": {
      if (!open) return null;
      const products = s.category_id ? (await getStoreProducts({ category: s.category_id, page: 1 })).products : catalog;
      if (!products.length) return null;
      const href = s.category_id ? `/produtos?categoria=${s.category_id}` : "/produtos";
      return (
        <Reveal key={s.id}>
          <section className="mx-auto max-w-6xl px-4 md:px-6">
            <div className="mb-6 flex items-end justify-between gap-4">
              {s.title ? <h2 className="font-display text-3xl md:text-4xl">{s.title}</h2> : <span />}
              <Link href={href} className="group flex shrink-0 items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
                Ver todos <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" aria-hidden />
              </Link>
            </div>
            <ProductRail label={s.title || "Produtos"}>
              {products.slice(0, s.limit).map((p, i) => (
                <div key={p.id} className="w-[46%] shrink-0 snap-start sm:w-[31%] md:w-[calc(25%-1.125rem)]">
                  <ProductCard product={p} priority={index < 2 && i < 4} />
                </div>
              ))}
            </ProductRail>
          </section>
        </Reveal>
      );
    }

    case "categories": {
      const top = categories.filter((c) => !c.parent_id);
      if (!open || !top.length) return null;
      // foto de capa: o primeiro produto com foto da categoria (ou de uma subcategoria)
      const parentOf = new Map(categories.map((c) => [c.id, c.parent_id]));
      const rootOf = (id: string | null) => {
        let cur = id;
        while (cur && parentOf.get(cur)) cur = parentOf.get(cur)!;
        return cur;
      };
      const cover = (id: string) => catalog.find((p) => p.image_path && rootOf(p.category_id) === id)?.image_path ?? null;
      return (
        <Reveal key={s.id}>
          <section className="mx-auto max-w-6xl px-4 md:px-6">
            {s.title && <h2 className="mb-6 text-center font-display text-3xl md:text-4xl">{s.title}</h2>}
            <nav aria-label="Categorias" className="flex flex-wrap justify-center gap-4">
              {top.map((c) => {
                const img = cover(c.id);
                return (
                  <Link
                    key={c.id}
                    href={`/produtos?categoria=${c.id}`}
                    className="group relative flex aspect-[16/9] w-full max-w-sm items-end overflow-hidden rounded-2xl bg-linho sm:w-[calc(50%-0.5rem)] lg:w-[calc(33.333%-0.75rem)]"
                  >
                    {img && (
                      <Image
                        src={productImageUrl(img)}
                        alt=""
                        fill
                        sizes="(max-width: 640px) 100vw, 384px"
                        className="object-cover transition-transform duration-700 group-hover:scale-105"
                      />
                    )}
                    <span className={`absolute inset-0 ${img ? "bg-gradient-to-t from-tinta/75 via-tinta/20 to-transparent" : "bg-[radial-gradient(circle_at_70%_30%,rgba(226,190,140,0.45),transparent_60%)]"}`} aria-hidden />
                    <span className={`relative flex w-full items-center justify-between p-5 font-display text-2xl ${img ? "text-marfim" : "text-tinta"}`}>
                      {c.name}
                      <ArrowRight className="size-5 transition-transform group-hover:translate-x-1" aria-hidden />
                    </span>
                  </Link>
                );
              })}
            </nav>
          </section>
        </Reveal>
      );
    }

    case "banner": {
      if (!s.image_path) return null;
      const img = (
        <div className="relative aspect-[16/7] overflow-hidden rounded-lg bg-muted md:aspect-[16/5]">
          <Image src={storeAssetUrl(s.image_path)} alt={s.alt} fill sizes="(max-width: 1200px) 100vw, 1200px" className="object-cover" />
        </div>
      );
      return (
        <Scheduled key={s.id} startsAt={s.starts_at} endsAt={s.ends_at}>
          <section className="mx-auto max-w-6xl px-4 md:px-6">
            {s.link ? (
              <Link href={s.link} className="block">
                {img}
              </Link>
            ) : (
              img
            )}
          </section>
        </Scheduled>
      );
    }

    case "text":
      if (!s.title && !s.body) return null;
      return (
        <section key={s.id} className="mx-auto max-w-3xl px-4 text-center md:px-6">
          {s.title && <h2 className="mb-4 font-display text-3xl">{s.title}</h2>}
          {s.body && <p className="whitespace-pre-line leading-relaxed text-muted-foreground">{s.body}</p>}
        </section>
      );
  }
}
