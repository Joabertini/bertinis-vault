/**
 * Lo que los objetos mágicos le suman al personaje en la hoja.
 *
 * Es solo para mostrar: lo que viaja a Foundry sigue sin estos bonos, porque
 * allá los aplica el propio objeto y sumarían dos veces.
 *
 * Cuenta lo puesto: la armadura y el escudo que se llevan, las armas, y lo
 * demás de la mochila que no sea una armadura de repuesto. Lo que pide
 * sintonía, solo sintonizado y hasta `ATTUNEMENT_SLOTS`.
 */
import type { CharacterBuild, NormalizedEquipmentEntry } from "@bertinis-vault/contracts";
import { ATTUNEMENT_SLOTS, deriveCharacterBuild } from "@bertinis-vault/domain";
import { itemEffects, type ItemEffect, type ItemRow } from "@bertinis-vault/vetools-index";
import type { RulesVersion } from "@bertinis-vault/vetools-ref";

import { itemInfoFor } from "./index-options";

type AbilityId = keyof CharacterBuild["abilities"]["final"];

export type ActiveMagic = { entry: NormalizedEquipmentEntry; row: ItemRow; effect: ItemEffect };

const rulesOf = (build: CharacterBuild): RulesVersion => (build.meta.rulesVersion === "5e-2024" ? "2024" : "2014");
const typeOf = (row: ItemRow) => (row.type ?? "").split("|")[0] ?? "";

export function activeMagicFor(build: CharacterBuild, rulesVersion = rulesOf(build)): ActiveMagic[] {
  const active: ActiveMagic[] = [];
  const seen = new Set<string>();
  let attuned = 0;

  for (const entry of build.choices.normalized?.equipment ?? []) {
    const id = entry.itemId ?? "";
    const row = id ? itemInfoFor(id, rulesVersion, build.sourceBooks?.[`item:${id}`]) : null;
    if (!row || seen.has(row.name)) continue;
    const spare = entry.category !== "armor" && entry.category !== "shield" && ["LA", "MA", "HA", "S"].includes(typeOf(row));
    if (spare) continue;
    if (row.attunement === 1) {
      if (!entry.attuned || attuned >= ATTUNEMENT_SLOTS) continue;
      attuned += 1;
    }
    seen.add(row.name);
    const effect = itemEffects[`${row.name}|${row.source}`];
    if (!effect) continue;
    // Sin sintonía, un aumento de característica es un libro que se consume: se anota a mano.
    active.push({ entry, row, effect: row.attunement === 1 ? effect : { ...effect, add: {} } });
  }

  return active;
}

export type MagicEffects = {
  ac: number;
  save: number;
  saveBy: Partial<Record<AbilityId, number>>;
  spellAttack: number;
  spellDc: number;
};

/** Si el bono de CA de este objeto vale con lo que el personaje lleva puesto. */
export function acApplies(effect: ItemEffect, wearing: { armor: boolean; shield: boolean }): boolean {
  return !(effect.unarmoredOnly && wearing.armor) && !((effect.noShield || effect.unarmoredOnly) && wearing.shield);
}

export function magicEffectsFor(build: CharacterBuild, rulesVersion = rulesOf(build)): MagicEffects {
  const equipment = build.choices.normalized?.equipment ?? [];
  const wearing = {
    armor: equipment.some((entry) => entry.category === "armor"),
    shield: equipment.some((entry) => entry.category === "shield"),
  };
  const total: MagicEffects = { ac: 0, save: 0, saveBy: {}, spellAttack: 0, spellDc: 0 };

  for (const { effect } of activeMagicFor(build, rulesVersion)) {
    if (effect.ac && acApplies(effect, wearing)) total.ac += effect.ac;
    total.save += effect.save ?? 0;
    total.spellAttack += effect.spellAttack ?? 0;
    total.spellDc += effect.spellDc ?? 0;
    for (const [ability, value] of Object.entries(effect.saveBy ?? {}) as Array<[AbilityId, number]>) {
      total.saveBy[ability] = (total.saveBy[ability] ?? 0) + value;
    }
  }

  return total;
}

/** El bono propio de un arma de la mochila. */
export function weaponMagicFor(build: CharacterBuild, entry: NormalizedEquipmentEntry, rulesVersion = rulesOf(build)) {
  const found = activeMagicFor(build, rulesVersion).find((magic) => magic.entry.itemId === entry.itemId);
  return { attack: found?.effect.attack ?? 0, damage: found?.effect.damage ?? 0 };
}

const applied = new WeakSet<CharacterBuild>();

/**
 * El personaje como se muestra: características, CA, PG y conjuros con los
 * objetos puestos. Llamarlo dos veces no suma dos veces.
 */
export function withMagic(build: CharacterBuild): CharacterBuild {
  if (applied.has(build)) return build;
  const active = activeMagicFor(build);
  if (active.length === 0) return build;

  const final = { ...build.abilities.final };
  for (const { effect } of active) {
    for (const [ability, value] of Object.entries(effect.add ?? {}) as Array<[AbilityId, number]>) {
      final[ability] = Math.max(final[ability], Math.min(final[ability] + value, effect.cap ?? 30));
    }
  }
  for (const { effect } of active) {
    for (const [ability, value] of Object.entries(effect.set ?? {}) as Array<[AbilityId, number]>) {
      final[ability] = Math.max(final[ability], value);
    }
  }

  const magic = magicEffectsFor(build);
  const derived = deriveCharacterBuild({ ...build, abilities: { ...build.abilities, final } });
  const spellcasting = derived.derived.spellcasting;
  const shown: CharacterBuild = {
    ...derived,
    derived: {
      ...derived.derived,
      ac: derived.derived.ac + magic.ac,
      ...(spellcasting
        ? {
            spellcasting: {
              ...spellcasting,
              attackBonus: spellcasting.attackBonus + magic.spellAttack,
              saveDC: spellcasting.saveDC + magic.spellDc,
            },
          }
        : {}),
    },
  };
  applied.add(shown);
  return shown;
}
