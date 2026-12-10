"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Price } from "./price";

export type ShowcaseSlide = {
  id: string;
  slug: string;
  name: string;
  image: string;
  price: number;
  original_price: number | null;
  category: string | null;
  aroma: string | null;
};

const INTERVAL = 5500;

/** Vitrine giratória com os produtos reais da loja (troca sozinha, pausa ao passar o mouse). */
export function HeroShowcase({ slides }: { slides: ShowcaseSlide[] }) {
  const [current, setCurrent] = useState(0);
  const [paused, setPaused] = useState(false);
  const many = slides.length > 1;
  const go = useCallback((i: number) => setCurrent((i + slides.length) % slides.length), [slides.length]);

  useEffect(() => {
    if (!many || paused) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setTimeout(() => go(current + 1), INTERVAL);
    return () => clearTimeout(t);
  }, [current, paused, many, go]);

  if (!slides.length) return null;
  const slide = slides[current];

  return (
    <div
      className="relative mx-auto w-full max-w-md"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      aria-roledescription="carrossel"
      aria-label="Produtos em destaque"
    >
      {/* brilho de vela atrás da foto */}
      <div className="pointer-events-none absolute -inset-10 rounded-full bg-[radial-gradient(circle,rgba(226,190,140,0.55),transparent_65%)] blur-2xl animate-glow" aria-hidden />

      <div className="relative aspect-[4/5] overflow-hidden rounded-[2rem] bg-linho shadow-[0_30px_60px_-25px_rgba(52,48,44,0.45)]">
        {slides.map((s, i) => (
          <Link
            key={s.id}
            href={`/p/${s.slug}`}
            className={`absolute inset-0 transition-opacity duration-1000 ${i === current ? "opacity-100" : "pointer-events-none opacity-0"}`}
            aria-hidden={i !== current}
            tabIndex={i === current ? 0 : -1}
          >
            <Image
              src={s.image}
              alt={s.name}
              fill
              priority={i === 0}
              sizes="(max-width: 768px) 90vw, 448px"
              className={`object-cover ${i === current ? "animate-kenburns" : ""}`}
            />
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-tinta/85 via-tinta/40 to-transparent p-6 pt-20 text-marfim">
              {s.category && <p className="text-[11px] uppercase tracking-[0.25em] text-marfim/80">{s.category}</p>}
              <p className="mt-1 font-display text-2xl leading-tight">{s.name}</p>
              {s.aroma && <p className="mt-1 text-sm italic text-marfim/85">Notas de {s.aroma.toLowerCase()}</p>}
              <p className="mt-2 text-sm [&_*]:!text-marfim">
                <Price price={s.price} original={s.original_price} />
              </p>
            </div>
          </Link>
        ))}
      </div>

      {many && (
        <>
          <button
            type="button"
            onClick={() => go(current - 1)}
            className="absolute left-3 top-1/2 flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-marfim/80 text-tinta backdrop-blur transition hover:bg-marfim"
            aria-label="Produto anterior"
          >
            <ChevronLeft className="size-5" aria-hidden />
          </button>
          <button
            type="button"
            onClick={() => go(current + 1)}
            className="absolute right-3 top-1/2 flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-marfim/80 text-tinta backdrop-blur transition hover:bg-marfim"
            aria-label="Próximo produto"
          >
            <ChevronRight className="size-5" aria-hidden />
          </button>
          <div className="mt-5 flex justify-center gap-2">
            {slides.map((s, i) => (
              <button
                key={s.id}
                type="button"
                onClick={() => go(i)}
                className={`h-1.5 rounded-full transition-all ${i === current ? "w-8 bg-tinta" : "w-3 bg-cinza-areia hover:bg-tinta/50"}`}
                aria-label={`Ver ${s.name}`}
                aria-current={i === current}
              />
            ))}
          </div>
        </>
      )}
      <p className="sr-only" aria-live="polite">
        {slide.name}
      </p>
    </div>
  );
}
