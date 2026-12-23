/**
 * Los objetos mágicos cambian los números de la hoja, y lo que viaja a Foundry
 * no, porque allá los aplica el objeto.
 */

import { describe, expect, it } from "vitest";

import { buildCanonicalSnapshot, initialState, type BuilderState } from "@/lib/builder";
import { savingThrowChecksFor } from "@/lib/checks";
import { magicEffectsFor, withMagic } from "@/lib/magic";
import { sheetDataFor } from "@/lib/sheet-data";

const draft = (over: Partial<BuilderState> = {}): BuilderState => ({
  ...initialState,
  rulesVersion: "5e-2014",
  raceId: "human",
  classId: "fighter",
  backgroundId: "soldier",
  level: 1,
  weaponId: "",
  armorId: "",
  extraEquipmentText: "",
  attunedItemIds: [],
  ...over,
});

const saves = (state: BuilderState) => savingThrowChecksFor(buildCanonicalSnapshot(state)).map((check) => check.modifier);
const sheet = (state: BuilderState) => sheetDataFor(state, buildCanonicalSnapshot(state), "2014");

describe("objetos mágicos en la hoja", () => {
  const cloak = { extraEquipmentText: "cloak-of-protection", attunedItemIds: ["cloak-of-protection"] };

  it("la capa de protección suma +1 a la CA y a las salvaciones", () => {
    expect(sheet(draft(cloak)).armorClass).toBe(sheet(draft()).armorClass + 1);
    expect(saves(draft(cloak))).toEqual(saves(draft()).map((value) => value + 1));
  });

  it("sin sintonizar no suma", () => {
    const loose = draft({ extraEquipmentText: "cloak-of-protection" });
    expect(sheet(loose).armorClass).toBe(sheet(draft()).armorClass);
    expect(saves(loose)).toEqual(saves(draft()));
  });

  it("lo que se exporta queda sin el bono", () => {
    expect(buildCanonicalSnapshot(draft(cloak)).derived.ac).toBe(buildCanonicalSnapshot(draft()).derived.ac);
  });

  it("aplicarlo dos veces no suma dos veces", () => {
    const once = withMagic(buildCanonicalSnapshot(draft(cloak)));
    expect(withMagic(once).derived.ac).toBe(once.derived.ac);
  });

  it("no pasa de tres sintonías", () => {
    const ids = ["cloak-of-protection", "ring-of-protection", "staff-of-power", "bracers-of-defense"];
    const build = buildCanonicalSnapshot(draft({ extraEquipmentText: ids.join("\n"), attunedItemIds: ids }));
    const three = magicEffectsFor(build);
    expect(three.save).toBe(4);
  });

  it("los brazales no suman con armadura puesta", () => {
    const bracers = { extraEquipmentText: "bracers-of-defense", attunedItemIds: ["bracers-of-defense"] };
    expect(sheet(draft(bracers)).armorClass).toBe(sheet(draft()).armorClass + 2);
    expect(sheet(draft({ ...bracers, armorId: "chain-mail" })).armorClass).toBe(sheet(draft({ armorId: "chain-mail" })).armorClass);
  });

  it("un arma y una armadura +1 suman a ataque, daño y CA", () => {
    const plain = sheet(draft({ weaponId: "longsword", armorId: "chain-mail" }));
    const magic = sheet(draft({ weaponId: "1-longsword", armorId: "1-chain-mail" }));
    expect(magic.armorClass).toBe(plain.armorClass + 1);
    expect(magic.attacks[0]!.attackBonus).toBe(plain.attacks[0]!.attackBonus + 1);
    expect(magic.attacks[0]!.damageModifier).toBe(plain.attacks[0]!.damageModifier);
    expect(magic.attacks[0]!.damage).not.toBe(plain.attacks[0]!.damage);
  });

  it("un amuleto de salud fija Constitución en 19 y mueve los puntos de golpe", () => {
    const amulet = draft({ extraEquipmentText: "amulet-of-health", attunedItemIds: ["amulet-of-health"] });
    const con = sheet(amulet).abilities.find((entry) => entry.id === "con")!;
    expect(con.score).toBe(19);
    expect(sheet(amulet).hitPoints).toBeGreaterThan(sheet(draft()).hitPoints);
  });
});
