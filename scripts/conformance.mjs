#!/usr/bin/env node
// Runs the organizers' own checker on every site of the street, one after another.
//   node scripts/conformance.mjs [local|live] [--full]
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { serveStreet } from "./serve.mjs";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const place = process.argv[2] === "live" ? "live" : "local";
const full = process.argv.includes("--full");
const street = place === "local" ? await serveStreet() : { sites: JSON.parse((await import("node:fs")).readFileSync(join(ROOT, "street/sample/street.json"), "utf8")).origins.live, stop: () => {} };
let failed = 0;
for (const [id, origin] of Object.entries(street.sites)) {
  const args = [join(ROOT, "vendor/agentic-web/conformance/check_site.mjs"), `${origin}/`, ...(place === "local" ? ["--local-site"] : [])];
  // Not spawnSync: this process is also the web server.
  const { code, text } = await new Promise((done) => {
    let text = "";
    const child = spawn(process.execPath, args);
    child.stdout.on("data", (part) => { text += part; });
    child.stderr.on("data", (part) => { text += part; });
    child.on("close", (code) => done({ code, text }));
  });
  failed += code ? 1 : 0;
  console.log(`\n=== ${id} ${origin} exit ${code}`);
  console.log(full ? text : text.split("\n").filter((line) => /\b(PASS|FAIL|WARN|WARNING|INFO|DOWN|ERROR)\b/.test(line)).join("\n"));
}
await street.stop();
console.log(`\n${failed ? `${failed} site(s) did not pass.` : "Every site passed."}`);
process.exit(failed ? 1 : 0);
