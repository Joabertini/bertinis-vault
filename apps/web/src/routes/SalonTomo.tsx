/**
 * A character from Faro del Alba's hall, framed by farodelalba.com: the sheet and the reminders, as in the Codex.
 *
 * Read only. The visitor can roll and play with it, but nothing is saved and the edit switch is gone.
 * The character comes from the hall through this site's own `/api/faro-tomo`.
 */
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";

import { TomeWindow } from "@/components/codex/Tome";
import { classingLabelFor } from "@/lib/builder";
import { coerceBuilderState } from "@/lib/builder-state";
import { entryById, hitDieFor } from "@/lib/catalog";
import { tintFor } from "@/lib/class-tint";
import { FARO_APP, framed, tellFaro } from "@/lib/faro";
import { vaultBaseUrl } from "@/lib/vault-client";
import { rulesVersionOf, type SealedCharacter } from "@/lib/vault-store";

const ID = /^[0-9a-f]{32}$/;
type Phase = { kind: "reading" } | { kind: "open"; character: SealedCharacter } | { kind: "lost" };

const close = () => {
  if (framed()) tellFaro({ cerrar: true });
  else if (FARO_APP) window.location.href = `${FARO_APP}/salon`;
};

export default function SalonTomo() {
  const [params] = useSearchParams();
  const id = params.get("p") ?? "";
  const [view, setView] = useState<"hoja" | "vision">(params.get("v") === "vision" ? "vision" : "hoja");
  const [phase, setPhase] = useState<Phase>({ kind: "reading" });

  useEffect(() => {
    document.documentElement.classList.add("en-faro");
    return () => document.documentElement.classList.remove("en-faro");
  }, []);

  useEffect(() => {
    if (!ID.test(id)) {
      setPhase({ kind: "lost" });
      return;
    }
    let live = true;
    fetch(`${vaultBaseUrl()}/faro-tomo?p=${id}`)
      .then((response) => (response.ok ? response.json() : null))
      .then((tomo) => {
        if (!live) return;
        if (!tomo?.estado || typeof tomo.estado !== "object") return setPhase({ kind: "lost" });
        let state = coerceBuilderState(tomo.estado);
        // The hall keeps no inline pictures: its own portrait stands in.
        if (!state.coverImage && tomo.retrato === true && FARO_APP) {
          state = { ...state, coverImage: `https://lamina.${new URL(FARO_APP).host}/salon/${id}/retrato.jpg` };
        }
        const sealedAt = String(tomo.version ?? "").split("|")[0] ?? "";
        setPhase({ kind: "open", character: { id: `salon-${id}`, sealedAt, state } });
      })
      .catch(() => live && setPhase({ kind: "lost" }));
    return () => {
      live = false;
    };
  }, [id]);

  if (phase.kind === "reading") return null;
  if (phase.kind === "lost") {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-5 px-6 text-center">
        <p className="font-body text-lg text-bone">Este personaje no se puede abrir.</p>
        <button onClick={close} className="font-mono text-[14px] uppercase tracking-[0.1em] text-gold">
          ← Cerrar
        </button>
      </main>
    );
  }

  const { character } = phase;
  const { state } = character;
  const rulesVersion = rulesVersionOf(state);
  const classLine = classingLabelFor(state, (classId) => entryById("class", rulesVersion, classId)?.label ?? classId);

  return (
    <main>
      <TomeWindow
        character={character}
        accent={tintFor(state.classId)}
        hitDie={hitDieFor(state.classId, rulesVersion)}
        className={classLine}
        view={view}
        onSwitch={setView}
        onClose={close}
        onReforge={() => undefined}
        soloLectura
        // What is played stays on this page.
        onPatch={(patch) => setPhase({ kind: "open", character: { ...character, state: { ...state, ...patch } } })}
      />
    </main>
  );
}
