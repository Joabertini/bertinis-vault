/**
 * Un personaje que se jugó en Foundry vuelve: cambia lo de la partida, el
 * armado queda como estaba.
 */

import { describe, expect, it } from "vitest";

import { initialState, type BuilderState } from "@/lib/builder";
import { applyFoundryPlay, foundryMatch, type FoundryActor } from "@/lib/foundry-update";

const built: BuilderState = {
  ...initialState,
  rulesVersion: "5e-2014",
  characterName: "Lía",
  raceId: "human",
  classId: "wizard",
  subclassId: "",
  backgroundId: "sage",
  level: 1,
  str: 8,
  weaponId: "quarterstaff",
  armorId: "",
  extraEquipmentText: "spellbook",
  attunedItemIds: [],
  notes: "Mis notas",
  hoja: { equipped: { i1: true } },
};

const actor: FoundryActor = {
  name: "Lía",
  flags: { "bertinis-vault": { code: "A7K2-M9X4", actorId: "Actor.abc", biography: "<p>Mis notas</p>" } },
  items: [
    { type: "class", name: "Wizard", system: { identifier: "wizard", levels: 3, hd: { spent: 1 } } },
    { type: "weapon", name: "Quarterstaff", system: { identifier: "quarterstaff", quantity: 1 } },
    { type: "equipment", name: "Cloak of Protection", system: { identifier: "cloak-of-protection", quantity: 1, attuned: true } },
    { type: "consumable", name: "Potion of Healing", system: { quantity: 3 } },
    { type: "loot", name: "Carta sellada", system: { quantity: 1 } },
  ],
  effects: [{ statuses: ["prone"] }],
  system: {
    abilities: { str: { value: 14 } },
    attributes: { hp: { value: 7, max: null, temp: 2 } },
    currency: { gp: 40, sp: 5 },
    spells: { spell1: { value: 1 } },
    details: { biography: { value: "<p>Mis notas</p>" } },
  },
};

describe("traer de Foundry", () => {
  const result = applyFoundryPlay(built, actor);
  const hoja = result.state.hoja as Record<string, unknown>;

  it("actualiza nivel, golpes, monedas, espacios y condiciones", () => {
    expect(result.state.level).toBe(3);
    expect(hoja).toMatchObject({ hp: 7, temp: 2, hd: 2, currency: { gp: 40, sp: 5, pp: 0 }, conditions: ["prone"], foundry: "Actor.abc" });
    expect((hoja["pips"] as Record<string, number>)["turno:slot:1"]).toBe(3);
    expect(hoja).not.toHaveProperty("equipped");
  });

  it("trae los objetos con cantidad y sintonía, sin perder los que no conoce", () => {
    expect(result.state.extraEquipmentText.split("\n")).toEqual([
      "quarterstaff",
      "cloak-of-protection",
      "potion-of-healing x3",
      "Carta sellada",
    ]);
    expect(result.state.attunedItemIds).toEqual(["cloak-of-protection"]);
  });

  it("no pisa el armado y avisa lo que difiere", () => {
    expect(result.state.str).toBe(8);
    expect(result.state.raceId).toBe("human");
    expect(result.state.backgroundId).toBe("sage");
    expect(result.state.notes).toBe("Mis notas");
    expect(result.pending.some((line) => line.startsWith("Fuerza: 14"))).toBe(true);
  });

  it("reconoce al que ya está, sin duplicar", () => {
    const shelf = [{ id: "x", state: built, share: { code: "a7k2m9x4" } }];
    expect(foundryMatch(actor, shelf)).toEqual({ id: "x", certain: true });
    expect(foundryMatch({ ...actor, flags: {} }, shelf)).toEqual({ id: "x", certain: false });
    expect(foundryMatch({ ...actor, flags: {}, name: "Otra" }, shelf)).toBeNull();
    expect(foundryMatch(actor, [{ id: "y", state: result.state }])).toEqual({ id: "y", certain: true });
  });
});
