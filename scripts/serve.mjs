#!/usr/bin/env node
// Serves the built sites on this computer, each on its own port, with the live headers.
//   node scripts/serve.mjs [local] [--down <site>]... [--slow <ms>]
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { dirname, extname, join, normalize, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { readFileSync } from "node:fs";
import { stream } from "../kwits/sample-model.js";
import { headersFor } from "./headers.mjs";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml", ".txt": "text/plain; charset=utf-8", ".hocon": "text/plain; charset=utf-8", ".woff2": "font/woff2", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp" };

/** Start every site. Returns a function that stops them, and a list of requests seen. */
export async function serveStreet({ place = "local", down = [], slow = 0, model = null } = {}) {
  const { origins } = JSON.parse(readFileSync(join(ROOT, "street/sample/street.json"), "utf8"));
  const sites = origins[place];
  if (place === "live") {
    if (down.length || slow || model) throw new Error("Only a local street can be broken on purpose.");
    return { sites, seen: [], stop: async () => {} };
  }
  const partners = Object.entries(sites).filter(([id]) => id !== "kwits").map(([, origin]) => origin);
  const seen = [];
  const servers = [];
  for (const [id, origin] of Object.entries(sites)) {
    if (down.includes(id)) continue;
    const { hostname, port } = new URL(origin);
    const folder = join(ROOT, "dist", place, id);
    const server = createServer(async (request, response) => {
      const url = new URL(request.url, origin);
      seen.push({ site: id, method: request.method, path: request.url, from: request.headers.origin || "", auth: Boolean(request.headers.authorization) });
      if (id === "kwits" && url.pathname.startsWith("/sample/v1/")) return sample(request, response, url, { slow, model });
      return sendFile(folder, url.pathname, request, response, id === "kwits" ? partners : []);
    });
    await new Promise((ready, fail) => server.once("error", fail).listen(Number(port), hostname, ready));
    servers.push(server);
  }
  return { sites, seen, stop: () => Promise.all(servers.map((server) => new Promise((done) => { server.close(done); server.closeAllConnections(); }))) };
}

/** Send one file of a site, with the live headers. Nothing outside the folder is ever sent. */
export async function sendFile(folder, asked, request, response, partners = []) {
  const headers = headersFor(asked, { partners });
  try {
    const path = normalize(join(folder, decodeURIComponent(asked.endsWith("/") ? `${asked}index.html` : asked)));
    if (!path.startsWith(normalize(folder) + sep)) throw new Error("outside");
    const body = await readFile(path);
    response.writeHead(200, { "Content-Type": TYPES[extname(path)] || "application/octet-stream", "Cache-Control": "no-cache", ...headers });
    response.end(request.method === "HEAD" ? undefined : body);
  } catch {
    response.writeHead(404, { ...headers, "Content-Type": "text/plain; charset=utf-8" });
    response.end("Not found");
  }
}

async function sample(request, response, url, { slow, model }) {
  const open = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type, authorization", "Access-Control-Allow-Methods": "POST, GET, OPTIONS", "X-Nsdeploy-LLM-Route": "mock" };
  if (request.method === "OPTIONS") { response.writeHead(204, open); return response.end(); }
  if (url.pathname.endsWith("/models")) { response.writeHead(200, { ...open, "Content-Type": "application/json" }); return response.end('{"object":"list","data":[{"id":"mock-1","object":"model"}]}'); }
  const parts = [];
  for await (const part of request) parts.push(part);
  if (slow) await new Promise((done) => setTimeout(done, slow));
  try {
    const body = JSON.parse(Buffer.concat(parts).toString("utf8"));
    const text = (model && await model(body)) || stream(body);
    response.writeHead(200, { ...open, "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store" });
    response.end(text);
  } catch (error) {
    response.writeHead(400, { ...open, "Content-Type": "application/json" });
    response.end(JSON.stringify({ error: { message: error.message } }));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const down = args.flatMap((arg, index) => (arg === "--down" ? [args[index + 1]] : []));
  const { sites } = await serveStreet({ down, slow: Number(args[args.indexOf("--slow") + 1]) || 0 });
  for (const [id, origin] of Object.entries(sites)) console.log(`${down.includes(id) ? "DOWN " : ""}${id.padEnd(18)} ${origin}`);
}
