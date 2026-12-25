#!/usr/bin/env node
// Stall Kit: turns a shop's details into a website with its own agent.
//
//   node stall-kit/make-stall.mjs my-shop/ --out site/ --kwits https://kwits.example
//
// my-shop/shop.json   the shop's public details
// my-shop/slip.json   its sealed slip, made on the owner's own page (optional at first)
// my-shop/stall-keys.json is made on the first run. Keep it private.

import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { newStallKeys, newStreetKey } from "../core/slips.js";
import { pictureFor } from "../web/trades.js";
import { stallManifest, stallNetwork } from "./network.mjs";
import { stallPage } from "./page.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = dirname(HERE);
export const SKILL = process.env.AGENTIC_WEB_SKILL || join(ROOT, "vendor/agentic-web/skills/agentify-website");
const json = (value) => `${JSON.stringify(value, null, 2)}\n`;

/** Check shop.json before building, and say what is wrong in plain words. */
export function checkShop(shop) {
  const problems = [];
  const text = (name, max) => { if (typeof shop[name] !== "string" || !shop[name].trim() || shop[name].length > max) problems.push(`"${name}" must be text of 1 to ${max} letters.`); };
  if (!/^[a-z][a-z0-9_]{2,40}$/.test(shop.id || "")) problems.push('"id" must be 3 to 41 small letters, digits or _, starting with a letter.');
  text("name", 60); text("trade", 40); text("line", 140); text("hours", 80);
  if (!Array.isArray(shop.sells) || !shop.sells.length || shop.sells.length > 30 || shop.sells.some((item) => typeof item !== "string" || item.length > 120)) problems.push('"sells" must be a list of 1 to 30 short lines.');
  if (shop.color && !/^#[0-9a-f]{6}$/i.test(shop.color)) problems.push('"color" must look like #f2a33a.');
  if (problems.length) throw new Error(`shop.json needs fixing:\n- ${problems.join("\n- ")}`);
  return shop;
}

/** Copy the kit's runtime and compile the network. A site gets only the pictures it shows. */
export function finishSite(out, { manifest, network, name, pictures }) {
  if (!existsSync(SKILL)) throw new Error("The agentic-web kit is missing. Run: npm run setup");
  cpSync(join(SKILL, "runtime"), join(out, "runtime"), { recursive: true });
  cpSync(join(ROOT, "core"), join(out, "core"), { recursive: true });
  cpSync(join(ROOT, "web"), join(out, "web"), { recursive: true, filter: (path) => !/\.webp$/.test(path) || pictures.some((picture) => basename(path).startsWith(picture)) });
  writeFileSync(join(out, "agent-manifest.json"), json(manifest));
  writeFileSync(join(out, "links.json"), json({ version: 1, networks: { [name]: {} } }));
  writeFileSync(join(out, `${name}.hocon`), json(network));
  const built = spawnSync(process.execPath, [join(SKILL, "scripts/build_network.mjs"), `${name}.hocon`, "--manifest", "agent-manifest.json"], { cwd: out, encoding: "utf8" });
  if (built.status !== 0) throw new Error(`${name}: the network did not build.\n${built.stdout}${built.stderr}`);
  return built.stdout;
}

/** Build one stall's website. */
export function makeStall(shopInput, { out, kwits, sampleRouter = "", slip = null, sample = null }) {
  const shop = checkShop(shopInput);
  mkdirSync(join(out, "bridge"), { recursive: true });
  for (const file of ["shared-actions.js", "site-actions.js", "notebook-page.js", "page.js", "bridge/bridge-actions.js", "stall.css"]) cpSync(join(HERE, "template", file), join(out, file));
  writeFileSync(join(out, "stall-config.js"), `export const SHOP_ID = ${JSON.stringify(shop.id)};\nexport const CALLERS = ${JSON.stringify([new URL(kwits).origin])};\nexport const SAMPLE = ${Boolean(sample)};\n`);
  writeFileSync(join(out, "shop.json"), json(shop));
  writeFileSync(join(out, "index.html"), stallPage(shop, { kwits }));
  writeFileSync(join(out, "color.css"), `:root { --stall: ${shop.color || "#f2a33a"}; }\n`);
  if (slip) writeFileSync(join(out, "slip.json"), json(slip));
  if (sample) {
    writeFileSync(join(out, "sample-notebook.txt"), sample.notebook);
    writeFileSync(join(out, "sample-keys.json"), json(sample.keys));
  }
  return finishSite(out, { manifest: stallManifest(shop, { sampleRouter }), network: stallNetwork(shop), name: shop.id, pictures: [`${pictureFor(shop.trade)}-front`, "awning-front"] });
}

async function main(args) {
  const value = (name) => { const at = args.indexOf(name); return at < 0 ? "" : args[at + 1]; };
  const folder = resolve(args[0] || ".");
  const out = resolve(value("--out") || join(folder, "site"));
  if (!args[0] || !value("--kwits")) {
    console.log("Usage: node stall-kit/make-stall.mjs <shop folder> --kwits <address of the street's Kwits site> [--out <folder>]");
    process.exit(2);
  }
  const shop = JSON.parse(readFileSync(join(folder, "shop.json"), "utf8"));
  const keyFile = join(folder, "stall-keys.json");
  if (!existsSync(keyFile)) {
    const { privateKey, publicKey } = await newStallKeys();
    writeFileSync(keyFile, json({ stall: shop.id, streetKey: value("--street-key") || newStreetKey(), privateKey, publicKey }), { mode: 0o600 });
    console.log(`Made ${basename(keyFile)}. Keep it private. Give the street its "publicKey" only.`);
  }
  const slipFile = join(folder, "slip.json");
  makeStall(shop, { out, kwits: value("--kwits"), slip: existsSync(slipFile) ? JSON.parse(readFileSync(slipFile, "utf8")) : null });
  console.log(`${shop.name} is ready in ${out}${existsSync(slipFile) ? "" : "\nIt has no slip yet. Open the page, read the notebook, seal, and put slip.json in the shop folder."}`);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2)).catch((error) => { console.error(error.message); process.exit(1); });
