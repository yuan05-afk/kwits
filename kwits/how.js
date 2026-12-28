// The page that explains: a circle of three to play with, and the bars.
import { circleDemo } from "./circle-demo.js";

circleDemo(document.getElementById("amounts"), document.getElementById("try"));
// The bars grow when they are first seen, so the difference between them is what moves.
const bars = new IntersectionObserver((seen) => { for (const { isIntersecting, target } of seen) if (isIntersecting) { target.style.setProperty("--share", target.dataset.share); bars.unobserve(target); } }, { rootMargin: "0px 0px -12% 0px" });
for (const bar of document.querySelectorAll("[data-share]")) bars.observe(bar);
