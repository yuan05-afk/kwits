// Makes a built site quick to open: few files, small files, and names that change with the
// content, so a browser keeps them and never asks for the same file twice.
// Without esbuild (npm install) the site stays as it is and works the same, only slower.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, relative } from "node:path";

// A mode of the kit that these sites never turn on. It is 1.6 MB, so it stays out.
const RUNNER = "./generated/agent-runner.bundle.js";
const slashes = (path) => path.replaceAll("\\", "/");

export function pack(out) {
  let esbuild;
  try { esbuild = createRequire(import.meta.url)("esbuild"); } catch { return false; }
  const pages = readdirSync(out).filter((file) => file.endsWith(".html"));
  const html = Object.fromEntries(pages.map((page) => [page, readFileSync(join(out, page), "utf8")]));
  const found = (pattern) => [...new Set(Object.values(html).flatMap((text) => [...text.matchAll(pattern)].map((match) => match[1])))];
  const modules = found(/<script type="module"[^>]* src="([^"]+)">/g);
  const first = found(/<script src="([^"]+)">/g);
  const styles = found(/<link rel="stylesheet" href="([^"]+)">/g);

  const shared = { absWorkingDir: out, bundle: true, minify: true, legalComments: "none", target: "es2022", metafile: true, logLevel: "error" };
  const mark = (files) => { const sum = createHash("sha256"); for (const file of files.sort()) sum.update(readFileSync(join(out, file))); return sum.digest("hex").slice(0, 8); };
  const inputs = (options) => Object.keys(esbuild.buildSync({ ...shared, ...options, write: false, outdir: join(out, "assets") }).metafile.inputs).filter((file) => existsSync(join(out, file)));
  const made = {};

  // The styles of a site are one file. The typeface goes next to it.
  const sheet = { stdin: { contents: styles.map((file) => `@import "./${file}";`).join("\n"), loader: "css", resolveDir: out, sourcefile: "styles.css" }, loader: { ".woff2": "file" }, assetNames: "[name]-[hash]", target: "esnext" };
  const style = `assets/style-${mark(inputs(sheet))}.css`;
  const css = esbuild.buildSync({ ...shared, ...sheet, outfile: join(out, style) });
  const font = Object.keys(css.metafile.outputs).find((file) => file.endsWith(".woff2"));

  // A small script that must run before the first paint.
  for (const file of first) {
    made[file] = `assets/first-${mark([file])}.js`;
    esbuild.buildSync({ ...shared, entryPoints: [file], format: "iife", outfile: join(out, made[file]) });
  }

  // The kit loads site-actions.js by its own name while the page runs. Both must share one
  // table, so they are packed together and keep their common parts in shared files.
  const options = { format: "esm", splitting: true, external: [RUNNER], chunkNames: "assets/[name]-[hash]" };
  const entries = [...modules, ...(existsSync(join(out, "site-actions.js")) ? ["site-actions.js"] : [])];
  const version = mark(inputs({ ...options, entryPoints: entries }));
  for (const file of modules) made[file] = `assets/${file.replace(/^.*\/|\.js$/g, "")}-${version}.js`;
  const { metafile } = esbuild.buildSync({ ...shared, ...options, allowOverwrite: true, outdir: out, entryPoints: entries.map((file) => ({ in: file, out: (made[file] || file).replace(/\.js$/, "") })) });
  const outputs = Object.fromEntries(Object.entries(metafile.outputs).map(([file, info]) => [slashes(file), info]));
  const needs = (file, seen = new Set()) => { for (const { path, kind, external } of outputs[file].imports) if (!external && kind === "import-statement" && !seen.has(path)) { seen.add(path); needs(path, seen); } return seen; };
  for (const file of Object.keys(outputs)) {
    const code = readFileSync(join(out, file), "utf8");
    if (code.includes(RUNNER)) writeFileSync(join(out, file), code.replaceAll(RUNNER, "../runtime/generated/agent-runner.bundle.js"));
  }

  for (const page of pages) {
    let text = html[page];
    const used = modules.filter((file) => new RegExp(`type="module"[^>]* src="${file}"`).test(text));
    const links = [...new Set(used.flatMap((file) => [...needs(made[file])]))].map((file) => `<link rel="modulepreload" href="${file}">\n`);
    styles.forEach((file, index) => { text = text.replace(`<link rel="stylesheet" href="${file}">\n`, index ? "" : `<link rel="stylesheet" href="${style}">\n`); });
    for (const [file, name] of Object.entries(made)) text = text.replaceAll(`src="${file}"`, `src="${name}"`);
    if (font) text = text.replace(/href="web\/fonts\/[^"]+\.woff2"/, `href="${slashes(relative(out, join(out, font)))}"`);
    writeFileSync(join(out, page), text.replace("</head>", `${links.join("")}</head>`));
  }
  return true;
}
