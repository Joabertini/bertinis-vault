/**
 * Lightfall as a React element. The engine lives in `lib/fondo`: it draws in a
 * worker when the browser can, so the page's thread is free while it animates.
 * Mount it through `LightfallBackdrop`, which loads it lazily and falls back to
 * the ember canvas without WebGL2.
 */
import { useEffect, useRef } from "react";

import { montarFondo } from "@/lib/fondo/montar";
import { normalizar } from "@/lib/fondo/motor";

/** The component's own props; `normalizar` holds their defaults and limits. */
export type LightfallProps = Record<string, unknown>;

export default function Lightfall(props: LightfallProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  // Constant per variant, so the string only changes when the variant does.
  const settings = JSON.stringify(props);

  useEffect(() => {
    if (!containerRef.current) return undefined;
    return montarFondo(
      containerRef.current,
      normalizar(JSON.parse(settings)),
      () => new Worker(new URL("../../lib/fondo/trabajador.ts", import.meta.url), { type: "module" }),
    );
  }, [settings]);

  return <div ref={containerRef} className="relative w-full h-full overflow-hidden" />;
}
