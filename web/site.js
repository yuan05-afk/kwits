// What every page shares: the menu on small screens, and parts that appear as you reach them.
import { still } from "./engraving.js";

const menu = document.getElementById("menu");
if (menu) {
  for (const link of menu.querySelectorAll("a")) link.addEventListener("click", () => { menu.open = false; });
  document.addEventListener("click", (event) => { if (!menu.contains(event.target)) menu.open = false; });
  menu.addEventListener("keydown", (event) => { if (event.key === "Escape") { menu.open = false; menu.querySelector("summary").focus(); } });
}
if (!still() && "IntersectionObserver" in window) {
  const seen = new IntersectionObserver((entries) => {
    for (const { isIntersecting, target } of entries) if (isIntersecting) { target.classList.add("here"); seen.unobserve(target); }
  }, { rootMargin: "0px 0px -8% 0px" });
  for (const part of document.querySelectorAll("[data-reveal]")) {
    if (part.getBoundingClientRect().top < innerHeight) continue; // already on the screen: leave it alone
    part.classList.add("waits");
    seen.observe(part);
  }
}
