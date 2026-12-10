"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

/** Fileira de produtos que desliza para os lados (arrastar no celular, setas no computador). */
export function ProductRail({ children, label }: { children: React.ReactNode; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: true, end: true });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setEdges({ start: el.scrollLeft <= 4, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 4 });
    update();
    el.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      el.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  const move = (dir: 1 | -1) => ref.current?.scrollBy({ left: dir * ref.current.clientWidth * 0.8, behavior: "smooth" });
  const arrow =
    "absolute top-[40%] z-10 hidden size-11 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-surface/95 shadow-md transition hover:bg-linho md:flex";

  return (
    <div className="relative" role="region" aria-label={label}>
      <div
        ref={ref}
        className="-mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-smooth px-4 pb-2 [scrollbar-width:none] md:mx-0 md:gap-6 md:px-0 [&::-webkit-scrollbar]:hidden"
      >
        {children}
      </div>
      {!edges.start && (
        <button type="button" onClick={() => move(-1)} className={`${arrow} -left-5`} aria-label="Anteriores">
          <ChevronLeft className="size-5" aria-hidden />
        </button>
      )}
      {!edges.end && (
        <button type="button" onClick={() => move(1)} className={`${arrow} -right-5`} aria-label="Próximos">
          <ChevronRight className="size-5" aria-hidden />
        </button>
      )}
    </div>
  );
}
