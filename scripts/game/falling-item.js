import { ASSETS } from "../core/config.js";
import { randomBetween } from "../core/random.js";
import { getFallDuration } from "./game-rules.js";

const ITEM_DETAILS = Object.freeze({
  gift: { image: ASSETS.gift, label: "Regalo" },
  snowGift: { image: ASSETS.snowGift, label: "Regalo nevado" },
  diamond: { image: ASSETS.diamond, label: "Estrella de diamante" }
});

export function createFallingItem(container, kind, onCollect, round) {
  const details = ITEM_DETAILS[kind];
  if (!details) throw new Error(`Tipo de objeto desconocido: ${kind}`);

  const item = document.createElement("button");
  const image = document.createElement("img");
  const duration = getFallDuration(kind, round);
  const fallDistance = container.clientHeight + 120;
  item.type = "button";
  item.className = `falling-item${kind === "snowGift" ? " falling-item--snow" : ""}${kind === "diamond" ? " falling-item--diamond" : ""}`;
  item.setAttribute("aria-label", `Abrir ${details.label}`);
  item.style.left = `${randomBetween(8, 92)}%`;
  item.style.setProperty("--fall-duration", `${duration}s`);
  item.style.setProperty("--fall-distance", `${fallDistance}px`);
  image.src = details.image;
  image.alt = "";
  item.append(image);

  let collected = false;
  let timeout;
  item.addEventListener("click", (event) => {
    event.stopPropagation();
    if (collected) return;
    collected = true;
    item.classList.add("is-collected");
    onCollect(kind, item);
    window.setTimeout(() => {
      window.clearTimeout(timeout);
      item.remove();
    }, 300);
  });

  container.append(item);
  timeout = window.setTimeout(() => item.remove(), (duration + 1) * 1000);
  return {
    element: item,
    remove() {
      window.clearTimeout(timeout);
      item.remove();
    }
  };
}
