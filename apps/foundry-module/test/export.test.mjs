import assert from "node:assert/strict";
import { test } from "node:test";

import { actorFileFor } from "../src/export.js";

test("the file carries which actor it is and keeps the other flags", () => {
  const file = actorFileFor({
    uuid: "Actor.abc",
    toObject: () => ({ name: "Lía del Río", flags: { "bertinis-vault": { code: "A7K2-M9X4" } } }),
  });

  assert.equal(file.name, "Lía-del-Río.json");
  assert.deepEqual(JSON.parse(file.text).flags["bertinis-vault"], { code: "A7K2-M9X4", actorId: "Actor.abc" });
});
