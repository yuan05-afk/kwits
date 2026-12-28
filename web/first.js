// Runs before the first paint. It decides how this page arrives: gliding over from another
// page of this site, or opening by itself.
(() => {
  const root = document.documentElement;
  const KEY = "arrived-from";
  const ORDER = ["/", "/how.html", "/privacy.html"];
  const place = (path) => ORDER.findIndex((end) => path.replace(/index\.html$/, "").endsWith(end));
  let from = "";
  try {
    const note = JSON.parse(sessionStorage.getItem(KEY) || "null");
    sessionStorage.removeItem(KEY);
    const reload = performance.getEntriesByType("navigation")[0]?.type === "reload";
    if (note && !reload && Date.now() - note.at < 8000) from = note.path;
  } catch { /* without storage, every page opens by itself */ }
  if (document.prerendering || from) root.dataset.came = "inside";

  addEventListener("pagereveal", (event) => {
    if (!event.viewTransition) return;
    const old = globalThis.navigation?.activation?.from?.url;
    const [a, b] = [place(old ? new URL(old).pathname : from), place(location.pathname)];
    if (a >= 0 && b >= 0 && a !== b) event.viewTransition.types?.add(b > a ? "forward" : "back");
  });
  // Left only when the browser really glides. Without that, the next page plays its own opening.
  addEventListener("pageswap", (event) => {
    if (!event.viewTransition) return;
    try { sessionStorage.setItem(KEY, JSON.stringify({ path: location.pathname, at: Date.now() })); } catch { /* fine */ }
  });
})();
