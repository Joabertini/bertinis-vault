/**
 * El personaje guardado en Faro (BuilderState) como actor de dnd5e, sin navegador ni Foundry.
 * Lo usa el agente de Faro del Alba para importar desde la ficha de la mesa. Se empaqueta con ../build-actor.mjs.
 */
import { buildCanonicalSnapshot, coerceBuilderState } from "../../packages/forge/src/builder";
import { missingPieces } from "../../packages/forge/src/derive";
import { buildFoundryActorPayload } from "../../packages/foundry-exporter/src/index";

export function actorDe(estado: unknown) {
  const state = coerceBuilderState(estado as never);
  const falta = missingPieces(state);
  if (falta.length) throw new Error(`Al personaje le falta: ${falta.join(", ")}.`);
  return buildFoundryActorPayload(buildCanonicalSnapshot(state));
}
