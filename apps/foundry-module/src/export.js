/**
 * A character as a file for the Forge: the actor as Foundry holds it, plus the
 * one thing the file would otherwise lose — which actor it is.
 */
export function actorFileFor(actor) {
  const data = actor.toObject();
  data.flags = { ...data.flags, "bertinis-vault": { ...data.flags?.["bertinis-vault"], actorId: actor.uuid } };
  const slug = String(data.name ?? "").trim().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "personaje";
  return { name: `${slug}.json`, text: JSON.stringify(data) };
}
