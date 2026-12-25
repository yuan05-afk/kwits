#!/usr/bin/env node
// Builds the street: Kwits and its stalls, each into its own folder, for its own address.
//   node scripts/build.mjs [local|live|test-a|test-b]
// The two test streets have their own ports, so tests never disturb a street you have open.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { importSigningKey, sealSlip } from "../core/slips.js";
import { finishSite, makeStall } from "../stall-kit/make-stall.mjs";
import { writeHosting } from "./hosting.mjs";
import { pictureFor } from "../web/trades.js";
import { kwitsManifest, kwitsNetwork, NETWORK } from "../kwits/network.mjs";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const place = process.argv[2] || "local";
const from = join(ROOT, "street/sample");
const read = (path) => JSON.parse(readFileSync(path, "utf8"));
const street = read(join(from, "street.json"));
const keys = read(join(from, "sample-keys.json"));
const origins = street.origins[place];
if (!origins) throw new Error(`street.json has no "${place}" addresses.`);
if (place === "live") for (const origin of Object.values(origins)) if (new URL(origin).protocol !== "https:" || new URL(origin).origin !== origin) throw new Error(`A public address must be a bare https address: ${origin}`);
const DIST = join(ROOT, "dist", place);
// Keep files a host put there, such as a link to its project. Replace everything else.
for (const site of existsSync(DIST) ? readdirSync(DIST) : []) {
  for (const file of readdirSync(join(DIST, site))) if (file !== ".vercel") rmSync(join(DIST, site, file), { recursive: true, force: true });
}
const sampleRouter = `${origins.kwits}/sample/v1`;

const stalls = [];
for (const id of street.stalls) {
  const shop = read(join(from, "stalls", id, "shop.json"));
  const owner = read(join(from, "stalls", id, "owner.json"));
  const slip = await sealSlip(owner, { stall: id, streetKey: keys.streetKey, signingKey: await importSigningKey(keys.stalls[id].privateKey) });
  makeStall(shop, {
    out: join(DIST, id), kwits: origins.kwits, sampleRouter, slip,
    sample: { notebook: readFileSync(join(from, "stalls", id, "notebook.txt"), "utf8"), keys: { note: keys.note, stall: id, streetKey: keys.streetKey, ...keys.stalls[id] } },
  });
  stalls.push({ id, name: shop.name, trade: shop.trade, color: shop.color, origin: origins[id], publicKey: keys.stalls[id].publicKey });
}

const out = join(DIST, "kwits");
mkdirSync(join(out, "bridge"), { recursive: true });
for (const file of readdirSync(join(ROOT, "kwits"))) {
  if (!["network.mjs", "bridge-actions.js", "sample-model.js", "sample-function.js"].includes(file)) cpSync(join(ROOT, "kwits", file), join(out, file), { recursive: true });
}
cpSync(join(ROOT, "kwits/bridge-actions.js"), join(out, "bridge/bridge-actions.js"));
const open = { id: street.id, name: street.name, sample: street.sample, stalls };
writeFileSync(join(out, "street.json"), JSON.stringify({ ...open, streetKey: keys.streetKey, sampleKeys: keys.stalls }, null, 2));
finishSite(out, { manifest: kwitsManifest(open, origins, { sampleRouter }), network: kwitsNetwork(open, origins), name: NETWORK, pictures: [...stalls.map((stall) => pictureFor(stall.trade)), "awning"] });
if (place === "live") {
  for (const id of street.stalls) writeHosting(join(DIST, id));
  writeHosting(out, { partners: stalls.map((stall) => stall.origin), sampleModel: join(ROOT, "kwits") });
}
console.log(`Built Kwits and ${stalls.length} stalls in ${DIST}`);
