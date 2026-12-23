#!/usr/bin/env node
/**
 * Los objetos mágicos que item.json no trae: qué hace cada uno (bonos y
 * características, leídos de los campos de 5etools) y las armas y armaduras
 * +1/+2/+3, armadas desde magicvariants.json sobre las filas base.
 *
 *   node scripts/build-magic-items.mjs <path-to-5etools-data-dir>
 */
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = path.join(process.cwd(), "packages", "vetools-index", "src", "data");
const ABILITY = { Strength: "str", Dexterity: "dex", Constitution: "con", Intelligence: "int", Wisdom: "wis", Charisma: "cha" };

const textOf = (node) =>
  typeof node === "string" ? node : node && typeof node === "object" ? Object.values(node).map(textOf).join(" ") : "";

/**
 * Los campos dicen cuánto; cuándo solo está en la frase. Un bono condicional
 * (contra ataques a distancia, como reacción, por aliado cercano) no se anota.
 */
export function effectOf(item) {
  const text = textOf(item.entries ?? []).replace(/\{@\w+ ([^}|]+)[^}]*\}/g, "$1");
  const sentences = text.split(/(?<=\.)\s+/);
  const about = (pattern) => sentences.filter((s) => /bonus/i.test(s) && pattern.test(s)).join(" ");
  const effect = {};

  const acText = about(/\bAC\b|Armor Class/);
  if (item.bonusAc && !/against ranged|for every|off ?hand|Reaction|bright light|on the boat|within \d+|you chose|of your choice|riders/i.test(acText)) {
    effect.ac = Number(item.bonusAc);
    if (/wearing no armor|do not wear armor/i.test(acText)) effect.unarmoredOnly = true;
    if (/no shield|aren't using a shield|or use a shield/i.test(acText)) effect.noShield = true;
  }

  const saveText = about(/saving throw/i);
  if (item.bonusSavingThrow && !/saving throws? against|of your choice|bright light|riders/i.test(saveText)) {
    const only = /bonus to (Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma) saving throws/.exec(saveText);
    if (only) effect.saveBy = { [ABILITY[only[1]]]: Number(item.bonusSavingThrow) };
    else effect.save = Number(item.bonusSavingThrow);
  }

  if (item.bonusSpellAttack) effect.spellAttack = Number(item.bonusSpellAttack);
  if (item.bonusSpellSaveDc) effect.spellDc = Number(item.bonusSpellSaveDc);
  const attack = item.bonusWeapon ?? item.bonusWeaponAttack;
  const damage = item.bonusWeapon ?? item.bonusWeaponDamage;
  if (attack) effect.attack = Number(attack);
  if (damage) effect.damage = Number(damage);

  const ability = item.ability;
  if (ability && !/^P(\||$)/.test(item.type ?? "") && !/exceed 20/i.test(text)) {
    if (ability.static) effect.set = ability.static;
    const add = Object.fromEntries(Object.entries(ability).filter(([key, value]) => Object.values(ABILITY).includes(key) && typeof value === "number"));
    if (Object.keys(add).length > 0) {
      effect.add = add;
      const cap = /maximum of (\d+)/i.exec(text);
      if (cap) effect.cap = Number(cap[1]);
    }
  }

  return Object.keys(effect).length > 0 ? effect : null;
}

const is2024 = (source) => source === "XPHB" || source === "XDMG";

function matches(base, rule) {
  return Object.entries(rule).every(([key, value]) =>
    key === "type" ? (base.type ?? "").split("|")[0] === String(value).split("|")[0] : base[key] === value,
  );
}

function main() {
  const dataDir = process.argv[2];
  if (!dataDir) {
    console.error("Usage: node scripts/build-magic-items.mjs <path-to-5etools-data-dir>");
    process.exit(1);
  }
  const read = (file) => JSON.parse(fs.readFileSync(path.join(dataDir, file), "utf8"));
  const rows = JSON.parse(fs.readFileSync(path.join(OUT_DIR, "item.json"), "utf8"));
  const bases = read("items-base.json").baseitem.filter((base) => !base.age);

  const effects = {};
  for (const item of read("items.json").item) {
    const effect = effectOf(item);
    if (effect) effects[`${item.name}|${item.source}`] = effect;
  }

  const variants = [];
  for (const variant of read("magicvariants.json").magicvariant) {
    if (!/^\+[123] (Weapon|Armor|Shield \(\*\))$/.test(variant.name)) continue;
    const inherits = variant.inherits;
    const shield = variant.name.includes("Shield");
    const armor = variant.name.endsWith("Armor");

    for (const base of bases) {
      if (is2024(base.source) !== is2024(inherits.source)) continue;
      if (armor && (base.type ?? "").split("|")[0] === "S") continue;
      if (!(variant.requires ?? []).some((rule) => matches(base, rule))) continue;
      if (variant.excludes && Object.entries(variant.excludes).some(([key, value]) => base[key] === value)) continue;
      const row = rows.find((entry) => entry.name === base.name && entry.source === base.source);
      if (!row || (shield && !/^S(\||$)/.test(base.type ?? ""))) continue;

      const name = `${inherits.namePrefix}${base.name}`;
      if (variants.some((entry) => entry.name === name && entry.source === inherits.source)) continue;
      if (rows.some((entry) => entry.name === name && entry.source === inherits.source)) continue;
      variants.push({ ...row, name, source: inherits.source, rarity: inherits.rarity, value: null, attunement: 0, baseName: base.name });
      effects[`${name}|${inherits.source}`] = effectOf({ ...inherits, entries: [] });
    }
  }

  fs.writeFileSync(path.join(OUT_DIR, "magic.json"), JSON.stringify({ effects, variants }));
  console.log(`${Object.keys(effects).length} efectos, ${variants.length} variantes`);
}

main();
