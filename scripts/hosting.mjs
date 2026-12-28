// Writes the settings a host needs, from the same header list the local server uses.
import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { headersFor } from "./headers.mjs";

/** Each path must match exactly one rule, so no header is ever sent twice. */
export function hostingRules(partners) {
  const rule = (source, example) => ({ source, headers: Object.entries(headersFor(example, { partners })).map(([key, value]) => ({ key, value })) });
  const open = "agent-manifest\\.json|links\\.json|agent-mcp\\.json|slip\\.json|[a-z0-9_]+\\.network\\.json|\\.well-known/.*";
  return [
    rule(`/(${open})`, "agent-manifest.json"),
    rule("/((?:[a-z-]+\\.html)?)", "index.html"),
    rule("/assets/(.*)", "assets/x.js"),
    rule("/speculation.json", "speculation.json"),
    rule("/runtime/sandbox-worker.js", "runtime/sandbox-worker.js"),
    rule("/bridge/(.*)", "bridge/action-bridge.html"),
    rule(`/((?!(?:${open})$|runtime/sandbox-worker\\.js$|speculation\\.json$|assets/|bridge/|sample/|api/|(?:[a-z-]+\\.html)?$).*)`, "page.js"),
  ];
}

export function writeHosting(out, { partners = [], sampleModel = "" } = {}) {
  const settings = { $schema: "https://openapi.vercel.sh/vercel.json", framework: null, buildCommand: null, installCommand: null, outputDirectory: ".", headers: hostingRules(partners) };
  if (sampleModel) {
    settings.rewrites = [{ source: "/sample/v1/:path*", destination: "/api/sample" }];
    mkdirSync(join(out, "api"), { recursive: true });
    writeFileSync(join(out, "api/sample.js"), readFileSync(join(sampleModel, "sample-function.js"), "utf8").replace("./sample-model.js", "./_sample-model.js"));
    cpSync(join(sampleModel, "sample-model.js"), join(out, "api/_sample-model.js"));
    writeFileSync(join(out, "package.json"), '{ "type": "module", "private": true }\n');
  }
  writeFileSync(join(out, "vercel.json"), `${JSON.stringify(settings, null, 2)}\n`);
}
