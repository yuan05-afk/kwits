// A tiny way to build page elements. Text always goes in as text, never as HTML, so words
// from a shop, a slip or an AI can never become part of the page's code.
export function h(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(props || {})) {
    if (value === undefined || value === null || value === false) continue;
    if (name.startsWith("on")) node.addEventListener(name.slice(2), value);
    else if (name === "class") node.className = value;
    else if (name === "value") node.value = value;
    else node.setAttribute(name, value === true ? "" : value);
  }
  node.append(...children.flat().filter((child) => child !== null && child !== undefined && child !== false));
  return node;
}

/** Model answers are shown as plain paragraphs, with **bold** kept. */
export function paragraphs(text) {
  return String(text || "").trim().split(/\n{2,}|\n(?=[-*] )/).filter(Boolean).map((part) => {
    const p = h("p");
    part.replace(/^[-*] /, "• ").split(/(\*\*[^*]+\*\*)/).forEach((piece) => {
      p.append(/^\*\*[^*]+\*\*$/.test(piece) ? h("strong", {}, piece.slice(2, -2)) : piece.replace(/^#+ /, ""));
    });
    return p;
  });
}
