// The headers every site is served with, here and in production. One list, so the local
// test is a real test.

const OPEN_FILES = ["agent-manifest.json", "network.json", "links.json", "agent-mcp.json", "slip.json"];

export function headersFor(path, { partners = [] } = {}) {
  const file = path.replace(/^\//, "");
  const base = {
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
    "Cross-Origin-Resource-Policy": "cross-origin",
    "Strict-Transport-Security": "max-age=31536000",
  };
  if (OPEN_FILES.includes(file) || file.endsWith(".network.json") || file.startsWith(".well-known/")) base["Access-Control-Allow-Origin"] = "*";
  // The name of a packed file changes with its content, so a browser may keep it for good.
  if (file.startsWith("assets/")) base["Cache-Control"] = "public, max-age=31536000, immutable";
  if (file === "speculation.json") return { ...base, "Content-Type": "application/speculationrules+json" };
  if (partners.length && (!file || /^[a-z-]+\.html$/.test(file))) base["Speculation-Rules"] = '"/speculation.json"'; // the next page is made ready while you point at its link
  if (file.startsWith("runtime/sandbox-worker.js")) return { ...base, "Content-Security-Policy": "default-src 'none'; script-src blob:; connect-src 'none'; worker-src 'none'" };
  const framed = file.startsWith("bridge/");
  const policy = [
    "default-src 'none'", "script-src 'self'", "style-src 'self'", "img-src 'self' data: blob:", "font-src 'self'", "media-src 'self'",
    // A visitor may bring any AI provider, or a model on their own computer.
    `connect-src 'self' https: http://localhost:* http://127.0.0.1:*`,
    `frame-src ${partners.length ? partners.join(" ") : "'none'"}`, "worker-src 'self'", "base-uri 'none'", "form-action 'none'", "object-src 'none'",
    ...(framed ? [] : ["frame-ancestors 'none'"]),
    "require-trusted-types-for 'script'", "trusted-types agentify-website",
  ];
  return { ...base, "Content-Security-Policy": policy.join("; ") };
}
