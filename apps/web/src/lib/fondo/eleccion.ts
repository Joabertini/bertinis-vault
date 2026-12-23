// Si el navegador puede dibujar el fondo en un worker: hace falta pasarle el canvas (OffscreenCanvas) y poder crear uno.
export function puedeTrabajador(g: { OffscreenCanvas?: unknown; Worker?: unknown; HTMLCanvasElement?: { prototype: object } }): boolean {
  const proto = g.HTMLCanvasElement?.prototype as { transferControlToOffscreen?: unknown } | undefined;
  return !!g.OffscreenCanvas && !!g.Worker && typeof proto?.transferControlToOffscreen === "function";
}
