#!/usr/bin/env node
// Runs the browser tests on two test streets at the same time, each on its own ports.
import { spawn, spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const files = readdirSync(join(ROOT, "tests/browser")).filter((file) => file.endsWith(".test.mjs")).sort();
const halves = { "test-a": files.filter((file) => file.startsWith("street")), "test-b": files.filter((file) => !file.startsWith("street")) };
for (const place of Object.keys(halves)) if (spawnSync(process.execPath, [join(ROOT, "scripts/build.mjs"), place], { stdio: "inherit" }).status) process.exit(1);
const codes = await Promise.all(Object.entries(halves).map(([place, list]) => new Promise((done) => {
  spawn(process.execPath, ["--test", "--test-concurrency=1", ...list.map((file) => join(ROOT, "tests/browser", file))], { cwd: ROOT, stdio: "inherit", env: { ...process.env, KWITS_PLACE: place } }).on("close", done);
})));
process.exit(codes.some(Boolean) ? 1 : 0);
