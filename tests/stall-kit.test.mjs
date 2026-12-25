import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkShop } from "../stall-kit/make-stall.mjs";
import { stallPage } from "../stall-kit/page.mjs";

const KIT = fileURLToPath(new URL("../stall-kit/make-stall.mjs", import.meta.url));
const shop = { id: "aling_test", name: "Test Store", trade: "Sari-sari store", line: "Open late.", hours: "6 to 10", sells: ["Rice"] };
const run = (...args) => spawnSync(process.execPath, [KIT, ...args], { encoding: "utf8" });

test("a shop folder becomes a site, and the private key stays out of it", () => {
  const folder = mkdtempSync(join(tmpdir(), "stall "));
  try {
    writeFileSync(join(folder, "shop.json"), JSON.stringify(shop));
    const first = run(folder, "--kwits", "https://kwits.example");
    assert.equal(first.status, 0, first.stderr);
    const site = join(folder, "site");
    for (const file of ["index.html", "agent-manifest.json", "aling_test.network.json", "bridge/action-bridge.html", "runtime/engine.js"]) assert.ok(existsSync(join(site, file)), file);
    const keys = JSON.parse(readFileSync(join(folder, "stall-keys.json"), "utf8"));
    for (const file of ["index.html", "stall-config.js", "agent-manifest.json", "shop.json"]) assert.ok(!readFileSync(join(site, file), "utf8").includes(keys.privateKey.d));
    assert.ok(!existsSync(join(site, "stall-keys.json")) && !existsSync(join(site, "sample-keys.json")));
    run(folder, "--kwits", "https://kwits.example");
    assert.deepEqual(JSON.parse(readFileSync(join(folder, "stall-keys.json"), "utf8")), keys, "a second run keeps the keys");
  } finally { rmSync(folder, { recursive: true, force: true }); }
});

test("bad shop details are explained, not built", () => {
  for (const bad of [{ id: "Bad Id" }, { name: "" }, { sells: [] }, { sells: "Rice" }, { color: "red;}" }, { line: "x".repeat(141) }]) assert.throws(() => checkShop({ ...shop, ...bad }), /needs fixing/);
  const wrong = run("no-such-folder", "--kwits", "https://kwits.example");
  assert.notEqual(wrong.status, 0);
  assert.equal(run().status, 2);
});

test("a shop's words cannot become code", () => {
  const page = stallPage({ ...shop, name: '<script>alert(1)</script>', sells: ['"><img src=x onerror=alert(1)>'] }, { kwits: "https://kwits.example" });
  assert.ok(!page.includes("<script>alert") && !page.includes("<img src=x"));
});
