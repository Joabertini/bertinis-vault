/**
 * Lo que cambia jugando en Foundry, puesto sobre un personaje de la Forja.
 *
 * Toca nivel, puntos de golpe, objetos, monedas, espacios, condiciones y
 * notas. Las elecciones de armado (especie, trasfondo,
 * características, mejoras, dotes, opciones de clase) no se tocan: lo que
 * difiera o no se pueda saber desde el actor se nombra, nunca se inventa.
 */
import type { BuilderState } from "./builder";
import { resolveDraft } from "./derive";
import { formatGearLine } from "./gear-lines";
import { itemInfoFor, slugOf } from "./index-options";
import { readFoundryActor } from "./foundry-import";

type FoundryItem = {
  _id?: string;
  type?: string;
  name?: string;
  system?: {
    identifier?: string;
    levels?: number;
    quantity?: number;
    attuned?: boolean | number;
    equipped?: boolean;
    type?: { value?: string };
    hd?: { spent?: number; denomination?: string };
    hitDiceUsed?: number;
  };
};

export type FoundryActor = {
  name?: string;
  items?: FoundryItem[];
  effects?: Array<{ disabled?: boolean; statuses?: string[] }>;
  flags?: { "bertinis-vault"?: { code?: string; actorId?: string; biography?: string } };
  system?: {
    abilities?: Record<string, { value?: number }>;
    attributes?: {
      hp?: { value?: number | null; max?: number | null; temp?: number | null };
      exhaustion?: number;
      death?: { success?: number; failure?: number };
      inspiration?: boolean;
    };
    currency?: Record<string, number>;
    spells?: Record<string, { value?: number | null }>;
    details?: { biography?: { value?: string } };
  };
};

export type ShelfEntry = { id: string; state: BuilderState; share?: { code: string } | undefined };

export type FoundryUpdate = {
  state: BuilderState;
  /** Qué cambió, para leerlo. */
  changes: string[];
  /** Lo que hay que revisar a mano en la Forja. */
  pending: string[];
};

const flagsOf = (actor: FoundryActor) => actor.flags?.["bertinis-vault"] ?? {};
const bare = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, "");
const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * El personaje del estante que es este actor. `certain` cuando lo dice el
 * código con el que se importó o el actor del que ya vino; si solo coinciden
 * nombre y clase, se pregunta.
 */
export function foundryMatch(actor: FoundryActor, shelf: readonly ShelfEntry[]): { id: string; certain: boolean } | null {
  const { code, actorId } = flagsOf(actor);
  const known = shelf.find(
    (entry) =>
      (actorId && (entry.state.hoja as { foundry?: string } | undefined)?.foundry === actorId) ||
      (code && entry.share && bare(entry.share.code) === bare(code)),
  );
  if (known) return { id: known.id, certain: true };

  const classes = new Set((actor.items ?? []).filter((item) => item.type === "class").map(idOf));
  const alike = shelf.find(
    (entry) => actor.name && sameName(entry.state.characterName, actor.name) && classes.has(entry.state.classId),
  );
  return alike ? { id: alike.id, certain: false } : null;
}

function idOf(item: FoundryItem): string {
  return item.system?.identifier?.trim() || slugOf(item.name ?? "");
}

const PHYSICAL = new Set(["weapon", "equipment", "consumable", "tool", "loot", "container", "backpack"]);
const ARMOR = new Set(["light", "medium", "heavy"]);
const CONDITIONS = new Set([
  "blinded", "charmed", "deafened", "exhaustion", "frightened", "grappled", "incapacitated", "invisible",
  "paralyzed", "petrified", "poisoned", "prone", "restrained", "stunned", "unconscious",
]);
const ABILITY_NAMES = { str: "Fuerza", dex: "Destreza", con: "Constitución", int: "Inteligencia", wis: "Sabiduría", cha: "Carisma" } as const;

/** El id del índice para un objeto del actor, o su nombre si el índice no lo conoce. */
function gearIdOf(item: FoundryItem, rules: "2014" | "2024"): string {
  const name = (item.name ?? "").trim();
  // "Longsword +1" en Foundry es "+1 Longsword" en los libros.
  const plus = /^(.*?),? \+([123])$/.exec(name);
  for (const candidate of [plus ? slugOf(`+${plus[2]} ${plus[1]}`) : slugOf(name), item.system?.identifier?.trim() ?? ""]) {
    if (candidate && itemInfoFor(candidate, rules)) return candidate;
  }
  return name;
}

function plainText(html: string): string {
  return html
    .replace(/<\/(p|div|li|h\d)>|<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function applyFoundryPlay(current: BuilderState, actor: FoundryActor): FoundryUpdate {
  const changes: string[] = [];
  const pending: string[] = [];
  const state: BuilderState = { ...current, extraClasses: current.extraClasses.map((extra) => ({ ...extra })) };
  const rules = state.rulesVersion === "5e-2024" ? "2024" : "2014";
  const items = actor.items ?? [];
  const system = actor.system ?? {};
  const read = readFoundryActor({ ...actor, type: "character", items });

  /* ---- niveles ---- */
  let leveled = false;
  for (const item of items.filter((entry) => entry.type === "class")) {
    const classId = idOf(item);
    const level = Math.min(20, Math.max(1, item.system?.levels ?? 1));
    if (classId === state.classId) {
      if (level !== state.level) {
        state.level = level;
        leveled = true;
      }
      continue;
    }
    const extra = state.extraClasses.find((entry) => entry.classId === classId);
    if (!extra) {
      state.extraClasses.push({ classId, subclassId: "", level });
      leveled = true;
    } else if (extra.level !== level) {
      extra.level = level;
      leveled = true;
    }
  }
  if (!state.subclassId && read?.state.classId === state.classId && read?.state.subclassId) {
    state.subclassId = read.state.subclassId;
    changes.push("Subclase");
  }
  if (leveled) {
    changes.push("Nivel");
    pending.push("Subiste de nivel: revisá en la Forja las mejoras y opciones que se eligen.");
    if (state.extraClasses.length === 0 && read) {
      state.hpMethod = read.state.hpMethod;
      state.hpRolls = read.state.hpRolls;
    }
  }

  /* ---- objetos ---- */
  const carried = items.filter(
    (item) => PHYSICAL.has(item.type ?? "") && item.name && item.name !== "Unarmed Strike",
  );
  const counts = new Map<string, number>();
  const attuned: string[] = [];
  for (const item of carried) {
    const id = gearIdOf(item, rules);
    counts.set(id, (counts.get(id) ?? 0) + (item.system?.quantity ?? 1));
    if (item.system?.attuned === true && !attuned.includes(id)) attuned.push(id);
  }
  const armor = carried.find(
    (item) => item.type === "equipment" && ARMOR.has(item.system?.type?.value ?? "") && item.system?.equipped,
  );
  const weapons = carried.filter((item) => item.type === "weapon").map((item) => gearIdOf(item, rules));
  state.armorId = armor ? gearIdOf(armor, rules) : "";
  state.weaponId = weapons.includes(state.weaponId) ? state.weaponId : (weapons[0] ?? "");
  state.extraEquipmentText = [...counts]
    .filter(([, quantity]) => quantity > 0)
    .map(([id, quantity]) => formatGearLine(id, quantity))
    .join("\n");
  state.attunedItemIds = attuned;
  changes.push("Objetos");

  /* ---- la partida ---- */
  const hoja = { ...(current.hoja ?? {}) } as Record<string, unknown>;
  // Lo marcado en la hoja se guarda por posición en la mochila, que acaba de cambiar.
  delete hoja["equipped"];
  delete hoja["attuned"];
  delete hoja["quantity"];
  const gone = new Set(carried.map((item) => (item.name ?? "").toLowerCase()));
  if (Array.isArray(hoja["quitados"])) hoja["quitados"] = (hoja["quitados"] as string[]).filter((name) => !gone.has(name.toLowerCase()));
  if (flagsOf(actor).actorId) hoja["foundry"] = flagsOf(actor).actorId;

  const attributes = system.attributes ?? {};
  const hp = attributes.hp ?? {};
  if (typeof hp.value === "number") hoja["hp"] = hp.value;
  if (typeof hp.max === "number" && hp.max > 0) hoja["hpMax"] = hp.max;
  hoja["temp"] = hp.temp ?? 0;
  if (typeof attributes.inspiration === "boolean") hoja["inspiration"] = attributes.inspiration;

  const classItems = items.filter((item) => item.type === "class");
  const spent = classItems.reduce((sum, item) => sum + (item.system?.hd?.spent ?? item.system?.hitDiceUsed ?? 0), 0);
  const totalLevel = classItems.reduce((sum, item) => sum + (item.system?.levels ?? 1), 0);
  if (totalLevel > 0) hoja["hd"] = Math.max(0, totalLevel - spent);

  if (system.currency) {
    hoja["currency"] = Object.fromEntries(["pp", "gp", "ep", "sp", "cp"].map((coin) => [coin, system.currency?.[coin] ?? 0]));
    changes.push("Monedas");
  }

  const pips = { ...((hoja["pips"] as Record<string, number> | undefined) ?? {}) };
  pips["system.attributes.exhaustion"] = attributes.exhaustion ?? 0;
  pips["system.attributes.death.success"] = attributes.death?.success ?? 0;
  pips["system.attributes.death.failure"] = attributes.death?.failure ?? 0;

  // Los espacios se guardan como gastados; el actor dice los que quedan.
  const resolved = resolveDraft(state);
  const casting = resolved.status === "ready" ? resolved.snapshot.derived.spellcasting : undefined;
  for (const [key, max] of Object.entries(casting?.slots ?? {})) {
    const pact = key === "pact";
    const left = system.spells?.[pact ? "pact" : `spell${key}`]?.value;
    const level = pact ? casting?.pactLevel : key;
    if (typeof left === "number" && level) pips[`turno:slot:${level}`] = Math.max(0, max - left);
  }
  hoja["pips"] = pips;

  hoja["conditions"] = [
    ...new Set(
      (actor.effects ?? [])
        .filter((effect) => !effect.disabled)
        .flatMap((effect) => effect.statuses ?? [])
        .filter((status) => CONDITIONS.has(status)),
    ),
  ];
  state.hoja = hoja;
  changes.push("Puntos de golpe, espacios y condiciones");

  /* ---- notas ---- */
  const written = flagsOf(actor).biography;
  const biography = system.details?.biography?.value ?? "";
  const changedThere = written === undefined ? !current.notes.trim() : biography !== written;
  const notes = plainText(biography);
  if (changedThere && notes && notes !== current.notes) {
    state.notes = notes;
    changes.push("Notas");
  }

  /* ---- lo que no se pisa ---- */
  // Los puntajes del actor son los de base, sin los objetos; los de la Forja se derivan igual.
  if (resolved.status === "ready") {
    for (const [id, label] of Object.entries(ABILITY_NAMES) as Array<[keyof typeof ABILITY_NAMES, string]>) {
      const there = system.abilities?.[id]?.value;
      const here = resolved.snapshot.abilities.final[id];
      if (typeof there === "number" && there !== here) pending.push(`${label}: ${there} en Foundry, ${here} en la Forja.`);
    }
  }
  // Un actor no distingue lo elegido de lo que la clase regala: los conjuros nuevos se nombran.
  if (resolved.status === "ready") {
    const known = new Set((resolved.snapshot.choices.normalized?.spells ?? []).map((spell) => slugOf(spell.label)));
    const extra = items.filter((item) => item.type === "spell" && item.name && !known.has(slugOf(item.name)));
    if (extra.length) pending.push(`Conjuros que no están en la Forja: ${extra.map((item) => item.name).join(", ")}.`);
  }
  for (const line of read?.resolved.filter((entry) => entry.startsWith("Dote: ")) ?? []) {
    const id = slugOf(line.slice("Dote: ".length));
    const taken = [state.featId, state.backgroundFeatId, ...Object.values(state.levelChoices).map((choice) => (choice.kind === "feat" ? choice.featId : ""))];
    if (!taken.includes(id)) pending.push(`${line}: no está entre tus elecciones.`);
  }

  return { state, changes, pending };
}
