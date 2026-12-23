/**
 * Monta el fondo dentro de `contenedor`. El dibujo corre en un worker si el
 * navegador puede; si el worker no arranca o avisa que falló, se pone un canvas
 * nuevo y el motor corre en el hilo principal.
 */
import { puedeTrabajador } from "./eleccion";
import { crearMotor, type Ajustes, type Motor } from "./motor";
import type { Mensaje } from "./trabajador";

type Destino = Pick<Motor, "medida" | "visible" | "puntero" | "destruir">;

/** Cuánto se le espera al worker, que primero tiene que bajar. */
const ESPERA_MS = 3000;

export function montarFondo(contenedor: HTMLElement, ajustes: Ajustes, crearTrabajador?: () => Worker): () => void {
  const reducir = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  const nuevoCanvas = () => {
    const c = document.createElement("canvas");
    c.className = "absolute inset-0 block w-full h-full";
    c.setAttribute("aria-hidden", "true");
    return c;
  };
  let canvas = nuevoCanvas();
  contenedor.append(canvas);

  let destino: Destino | null = null;
  let enPantalla = true;
  const medir = () => destino?.medida(contenedor.clientWidth, contenedor.clientHeight, window.devicePixelRatio || 1);
  const avisarVisible = () => destino?.visible(enPantalla && !document.hidden);
  const puntero = { x: 0, y: 0, dentro: false, presionado: false };
  const avisarPuntero = () => destino?.puntero(puntero.x, puntero.y, puntero.dentro, puntero.presionado);

  const enHilo = (): Motor | null =>
    crearMotor(canvas, ajustes, reducir, (cb) => requestAnimationFrame(cb), (id) => cancelAnimationFrame(id), () => {
      destino?.destruir();
      destino = enHilo();
      medir();
      avisarVisible();
    });

  let trabajador: Worker | null = null;
  let espera = 0;
  const volverAlHilo = () => {
    clearTimeout(espera);
    trabajador?.terminate();
    trabajador = null;
    // El canvas transferido ya no se puede usar desde acá.
    const c = nuevoCanvas();
    canvas.replaceWith(c);
    canvas = c;
    destino = enHilo();
    medir();
    avisarVisible();
    avisarPuntero();
  };

  if (crearTrabajador && puedeTrabajador(globalThis as never)) {
    try {
      const w = crearTrabajador();
      trabajador = w;
      const enviar = (mensaje: Mensaje) => w.postMessage(mensaje);
      const lienzo = canvas.transferControlToOffscreen();
      w.postMessage({ tipo: "iniciar", lienzo, ajustes, reducir } satisfies Mensaje, [lienzo]);
      destino = {
        medida: (ancho, alto, ratio) => enviar({ tipo: "medida", ancho, alto, ratio }),
        visible: (v) => enviar({ tipo: "visible", v }),
        puntero: (x, y, dentro, presionado) => enviar({ tipo: "puntero", x, y, dentro, presionado }),
        destruir: () => {
          enviar({ tipo: "destruir" });
          w.terminate();
        },
      };
      w.onmessage = (e) => {
        if (e.data?.listo) clearTimeout(espera);
        else if (e.data?.fallo && trabajador === w) volverAlHilo();
      };
      w.onerror = () => {
        if (trabajador === w) volverAlHilo();
      };
      espera = window.setTimeout(() => {
        if (trabajador === w) volverAlHilo();
      }, ESPERA_MS);
    } catch {
      volverAlHilo();
    }
  } else {
    destino = enHilo();
  }

  const ubicar = (event: PointerEvent) => {
    const rect = contenedor.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    return { x, y, dentro: x >= 0 && y >= 0 && x <= rect.width && y <= rect.height };
  };
  const alMover = (event: PointerEvent) => {
    Object.assign(puntero, ubicar(event));
    avisarPuntero();
  };
  const alApretar = (event: PointerEvent) => {
    const punto = ubicar(event);
    if (!punto.dentro) return;
    Object.assign(puntero, punto, { presionado: true });
    avisarPuntero();
  };
  const alSoltar = () => {
    puntero.presionado = false;
    avisarPuntero();
  };
  const alSalir = () => {
    Object.assign(puntero, { dentro: false, presionado: false });
    avisarPuntero();
  };
  // Sin lente ni aceleración al mantener apretado, el puntero no cambia nada.
  const escucha = ajustes.mouseInteraction || ajustes.holdToWarp;
  if (escucha) {
    window.addEventListener("pointermove", alMover, { passive: true });
    window.addEventListener("pointerdown", alApretar, { passive: true });
    window.addEventListener("pointerup", alSoltar, { passive: true });
    window.addEventListener("pointercancel", alSoltar, { passive: true });
    document.documentElement.addEventListener("pointerleave", alSalir);
  }

  const observarTam = new ResizeObserver(medir);
  observarTam.observe(contenedor);
  const observarVista = new IntersectionObserver((entradas) => {
    enPantalla = entradas.some((entrada) => entrada.isIntersecting);
    avisarVisible();
  });
  observarVista.observe(contenedor);
  document.addEventListener("visibilitychange", avisarVisible);
  medir();

  return () => {
    clearTimeout(espera);
    observarTam.disconnect();
    observarVista.disconnect();
    document.removeEventListener("visibilitychange", avisarVisible);
    if (escucha) {
      window.removeEventListener("pointermove", alMover);
      window.removeEventListener("pointerdown", alApretar);
      window.removeEventListener("pointerup", alSoltar);
      window.removeEventListener("pointercancel", alSoltar);
      document.documentElement.removeEventListener("pointerleave", alSalir);
    }
    destino?.destruir();
    destino = null;
    canvas.remove();
  };
}
