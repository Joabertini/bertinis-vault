// Empaqueta scripts/actor/entrada.ts en un solo archivo para Node: node scripts/build-actor.mjs [salida].
// La salida lleva datos de reglas: no se commitea, se copia a /opt/faro-agente/actor-forja.mjs en la VM.
import { createRequire } from "node:module";
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const raiz = fileURLToPath(new URL("..", import.meta.url));
const { build } = createRequire(createRequire(join(raiz, "apps/web/package.json")).resolve("vite"))("esbuild");
const salida = process.argv[2] ?? join(raiz, "actor-forja.mjs");
// Los paquetes exportan dist/; acá se toman de src/, sin compilar antes.
const paquetes = new Set(readdirSync(join(raiz, "packages")));
const fuentes = { name: "fuentes", setup(b) {
  b.onResolve({ filter: /^@bertinis-vault\// }, ({ path }) => {
    const [, nombre, ...resto] = path.split("/");
    if (paquetes.has(nombre)) return b.resolve(`./packages/${nombre}/src/${resto.join("/") || "index"}`, { resolveDir: raiz, kind: "import-statement" });
  });
} };
await build({ entryPoints: [join(raiz, "scripts/actor/entrada.ts")], outfile: salida, bundle: true, platform: "node", format: "esm", target: "node22", minify: true, legalComments: "none", plugins: [fuentes] });
console.log(salida);
