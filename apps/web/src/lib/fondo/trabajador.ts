/**
 * El fondo dibujado fuera del hilo principal: recibe el canvas ya transferido,
 * el tamaño, la visibilidad y el puntero. Contesta `{ listo: true }` si arrancó
 * o `{ fallo: true }` si acá no hay WebGL2 o cuadros, y la página lo dibuja ella.
 */
import { crearMotor, type Ajustes, type Motor } from "./motor";

export type Mensaje =
  | { tipo: "iniciar"; lienzo: OffscreenCanvas; ajustes: Ajustes; reducir: boolean }
  | { tipo: "medida"; ancho: number; alto: number; ratio: number }
  | { tipo: "visible"; v: boolean }
  | { tipo: "puntero"; x: number; y: number; dentro: boolean; presionado: boolean }
  | { tipo: "destruir" };

// Lo que se usa del ámbito del worker, sin la librería "webworker", que choca con la del DOM.
type Ambito = {
  requestAnimationFrame?: (cb: FrameRequestCallback) => number;
  cancelAnimationFrame: (id: number) => void;
  postMessage: (m: unknown) => void;
  onmessage: ((e: MessageEvent<Mensaje>) => void) | null;
};

const yo = self as unknown as Ambito;
let motor: Motor | null = null;
let lienzo: OffscreenCanvas;
let ajustes: Ajustes;
let reducir = false;
let medida: [number, number, number] | null = null;
let visible = true;

function arrancar(): boolean {
  const cuadro = yo.requestAnimationFrame;
  if (typeof cuadro !== "function") return false;
  motor = crearMotor(lienzo, ajustes, reducir, (cb) => cuadro.call(yo, cb), (id) => yo.cancelAnimationFrame(id), () => {
    // Contexto recuperado: se arma de nuevo con lo último que llegó.
    motor?.destruir();
    if (!arrancar()) return;
    if (medida) motor?.medida(...medida);
    motor?.visible(visible);
  });
  return Boolean(motor);
}

yo.onmessage = ({ data }) => {
  if (data.tipo === "iniciar") {
    ({ lienzo, ajustes, reducir } = data);
    yo.postMessage(arrancar() ? { listo: true } : { fallo: true });
  } else if (data.tipo === "medida") {
    medida = [data.ancho, data.alto, data.ratio];
    motor?.medida(...medida);
  } else if (data.tipo === "visible") {
    visible = data.v;
    motor?.visible(visible);
  } else if (data.tipo === "puntero") {
    motor?.puntero(data.x, data.y, data.dentro, data.presionado);
  } else {
    motor?.destruir();
    motor = null;
  }
};
