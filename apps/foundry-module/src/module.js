/**
 * Bertini's Vault — the Foundry end.
 *
 * A player types the code their character was built under, and this fetches it
 * and hands each reference to Plutonium.
 */

import { actorFileFor } from "./export.js";
import { importPayload } from "./import.js";
import { PlutoniumUnavailableError, isPlutoniumReady } from "./plutonium.js";

const MODULE_ID = "bertinis-vault";
const DEFAULT_VAULT_URL = "https://bertinis-vault.bertinisdnd.workers.dev";

/** The payload format this module understands. */
const SUPPORTED_PAYLOAD_VERSION = 1;

function t(key, data) {
  return game.i18n.format(`${MODULE_ID}.${key}`, data ?? {});
}

function setting(key) {
  return game.settings.get(MODULE_ID, key);
}

Hooks.once("init", () => {
  game.settings.register(MODULE_ID, "vaultUrl", {
    name: t("settings.vaultUrl.name"),
    hint: t("settings.vaultUrl.hint"),
    scope: "world",
    config: true,
    type: String,
    default: DEFAULT_VAULT_URL,
  });

  game.settings.register(MODULE_ID, "folderName", {
    name: t("settings.folderName.name"),
    hint: t("settings.folderName.hint"),
    scope: "world",
    config: true,
    type: String,
    default: "Bertini's Vault",
  });

  game.settings.register(MODULE_ID, "openSheetOnImport", {
    name: t("settings.openSheet.name"),
    hint: t("settings.openSheet.hint"),
    scope: "client",
    config: true,
    type: Boolean,
    default: true,
  });
});

Hooks.once("ready", () => {
  if (!isPlutoniumReady()) {
    // Said once, at startup, rather than when the player is mid-import.
    ui.notifications.warn(t("notifications.plutoniumMissing"));
  }
});

/** A button on the Actors tab, where a player goes to make a character. */
Hooks.on("renderActorDirectory", (app, html) => {
  const root = html instanceof HTMLElement ? html : html[0];
  const footer = root?.querySelector(".directory-footer") ?? root?.querySelector(".header-actions");
  if (!footer || footer.querySelector(`.${MODULE_ID}-import`)) return;

  const button = document.createElement("button");
  button.type = "button";
  button.className = `${MODULE_ID}-import`;
  button.innerHTML = `<i class="fas fa-dice-d20"></i> ${t("ui.importButton")}`;
  button.addEventListener("click", () => promptForCode());

  footer.append(button);

  const take = document.createElement("button");
  take.type = "button";
  take.className = `${MODULE_ID}-export`;
  take.innerHTML = `<i class="fas fa-file-arrow-down"></i> ${t("ui.exportButton")}`;
  take.addEventListener("click", () => promptForActor());
  footer.append(take);
});

/** Which of the player's own characters to take back to the Forge, as a file. */
export async function promptForActor() {
  const own = game.actors.filter((actor) => actor.type === "character" && actor.isOwner);
  if (!own.length) return ui.notifications.warn(t("errors.noCharacters"));

  const options = own
    .map((actor) => `<option value="${actor.id}">${foundry.utils.escapeHTML(actor.name)}</option>`)
    .join("");
  const id = await foundry.applications.api.DialogV2.prompt({
    window: { title: t("ui.exportTitle") },
    content: `<div class="${MODULE_ID}-prompt"><p>${t("ui.exportHelp")}</p><select name="actor">${options}</select></div>`,
    ok: { label: t("ui.exportAction"), callback: (_event, button) => button.form.elements.actor.value },
    rejectClose: false,
  });

  const actor = id && game.actors.get(id);
  if (!actor) return;
  const file = actorFileFor(actor);
  foundry.utils.saveDataToFile(file.text, "application/json", file.name);
}

/** Ask for a code. */
export async function promptForCode() {
  const content = `
    <div class="${MODULE_ID}-prompt">
      <p>${t("ui.promptHelp")}</p>
      <input type="text" name="code" placeholder="A7K2-M9X4" autocomplete="off" spellcheck="false" />
      <p class="notes">${t("ui.promptNote")}</p>
    </div>`;

  const code = await foundry.applications.api.DialogV2.prompt({
    window: { title: t("ui.importTitle") },
    content,
    ok: {
      label: t("ui.importAction"),
      callback: (_event, button) => button.form.elements.code.value?.trim(),
    },
    rejectClose: false,
  });

  if (code) await importByCode(code);
}

/**
 * Fetch a build and import it.
 *
 * Every failure here is something a player can act on — a typo, an expired
 * code, a module that needs updating — so each is reported as itself rather
 * than as a generic error.
 */
export async function importByCode(code) {
  const baseUrl = String(setting("vaultUrl")).replace(/\/+$/, "");

  let payload;
  try {
    const response = await fetch(`${baseUrl}/builds/${encodeURIComponent(code)}`);

    if (response.status === 404) return ui.notifications.error(t("errors.notFound", { code }));
    if (response.status === 400) return ui.notifications.error(t("errors.badCode", { code }));
    if (!response.ok) return ui.notifications.error(t("errors.server", { status: response.status }));

    ({ payload } = await response.json());
  } catch (error) {
    console.error(`${MODULE_ID} |`, error);
    return ui.notifications.error(t("errors.offline", { url: baseUrl }));
  }

  if (payload?.version !== SUPPORTED_PAYLOAD_VERSION) {
    return ui.notifications.error(t("errors.payloadVersion", { version: payload?.version }));
  }

  await runImport(payload, code);
}

async function runImport(payload, code) {
  const name = payload.identity.characterName;
  // A progress notification, the v13+ replacement for the deprecated
  // `SceneNavigation.displayProgressBar` (gone in v15).
  const notification = ui.notifications.info(t("notifications.importing", { name }), { progress: true });

  try {
    const folderId = await ensureFolder();

    const result = await importPayload(payload, {
      folderId,
      onProgress: ({ index, total }) => {
        notification?.update?.({ pct: (index + 1) / total });
      },
    });

    ui.notifications.remove?.(notification);

    // What the Forge needs to recognise this character on the way back, and to
    // tell a biography edited here from the one that was imported.
    await result.actor.setFlag(MODULE_ID, "code", code);
    await result.actor.setFlag(MODULE_ID, "biography", result.actor.system?.details?.biography?.value ?? "");

    // Nothing should have opened. If something did, name it here rather than
    // leaving the player to describe a window they did not ask for.
    if (result.windows?.length) {
      console.warn(`${MODULE_ID} | windows opened during the import:`, result.windows);
      const names = [...new Set(result.windows.map((w) => w.app))].join(", ");
      ui.notifications.warn(t("notifications.unexpectedWindows", { names }));
    }

    if (result.repairs?.length) {
      // The item is on the sheet, minus a damage part nothing could roll. Say
      // so: the player is the only one who can tell whether they miss it.
      console.warn(`${MODULE_ID} | damage parts Foundry cannot roll:`, result.repairs);
      for (const repair of result.repairs.slice(0, 5)) {
        ui.notifications.warn(
          t("notifications.droppedDamage", {
            name: repair.name,
            formulas: repair.dropped.join(", "),
          }),
        );
      }
    }

    if (result.failures.length) {
      // Naming what failed lets the player fix it in the builder and re-import.
      console.warn(`${MODULE_ID} | unresolved:`, result.failures);
      ui.notifications.warn(
        t("notifications.importedWithFailures", { name, count: result.failures.length }),
      );
      for (const failure of result.failures.slice(0, 5)) {
        ui.notifications.warn(`${failure.ref.hash} (${failure.ref.source}): ${failure.reason}`);
      }
    } else {
      ui.notifications.info(t("notifications.imported", { name, count: result.imported }));
    }

    if (setting("openSheetOnImport")) result.actor.sheet?.render(true);
    return result;
  } catch (error) {
    ui.notifications.remove?.(notification);

    if (error instanceof PlutoniumUnavailableError) {
      ui.notifications.error(error.message);
    } else {
      console.error(`${MODULE_ID} |`, error);
      ui.notifications.error(t("errors.importFailed", { message: error?.message ?? String(error) }));
    }

    throw error;
  }
}

/** The folder imports land in, created once. */
async function ensureFolder() {
  const name = String(setting("folderName")).trim();
  if (!name) return null;

  const existing = game.folders.find((f) => f.type === "Actor" && f.name === name);
  if (existing) return existing.id;

  const folder = await Folder.create({ name, type: "Actor" });
  return folder?.id ?? null;
}

// Exposed so a macro can import without going through the dialog.
Hooks.once("ready", () => {
  const module = game.modules.get(MODULE_ID);
  if (module) module.api = { importByCode, promptForCode, promptForActor };
});
