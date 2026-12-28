import test from "node:test";
import assert from "node:assert/strict";
import { hostingRules } from "../scripts/hosting.mjs";
import { headersFor } from "../scripts/headers.mjs";
import { GET, OPTIONS, POST } from "../kwits/sample-function.js";
import { reply } from "../kwits/sample-model.js";

test("every path gets exactly one header rule, the same as the local server", () => {
  const partners = ["https://a.example"];
  const rules = hostingRules(partners);
  for (const path of ["/", "/index.html", "/how.html", "/page.js", "/assets/page-1a2b3c4d.js", "/speculation.json", "/street.json", "/shop.json", "/agent-manifest.json", "/links.json", "/slip.json", "/agent-mcp.json", "/kwits_go_between.network.json", "/.well-known/kwits-agent.json", "/runtime/engine.js", "/runtime/sandbox-worker.js", "/bridge/action-bridge.html", "/bridge/agent-manifest.json", "/web/fonts/hanken-grotesk.woff2"]) {
    const match = rules.filter(({ source }) => new RegExp(`^${source}$`).test(path));
    assert.equal(match.length, 1, `${path} matches ${match.length} rules`);
    assert.deepEqual(Object.fromEntries(match[0].headers.map(({ key, value }) => [key, value])), headersFor(path, { partners }), path);
  }
});

test("the sample function refuses keys, junk and very long requests", async () => {
  const post = (body, headers = {}) => POST(new Request("https://x.example/", { method: "POST", body, headers }));
  assert.equal((await post("{}", { authorization: "Bearer sk-test" })).status, 400);
  assert.equal((await post("not json")).status, 400);
  assert.equal((await post("x".repeat(300001))).status, 413);
  const good = await post(JSON.stringify({ messages: [{ role: "user", content: "hi" }], tools: [] }));
  assert.match(await good.text(), /data: \[DONE\]/);
  assert.equal(good.headers.get("access-control-allow-origin"), "*");
  assert.equal(OPTIONS().status, 204);
  assert.equal((await GET().json()).data[0].id, "mock-1");
});

test("the sample script survives odd input", () => {
  for (const body of [{}, { messages: [] }, { messages: [{ role: "tool", content: "x" }], tools: [{}] }, { messages: [{ role: "user", content: null }], tools: [{ function: { name: "matchmaker" } }] }]) assert.ok(reply(body).content || reply(body).calls);
});
