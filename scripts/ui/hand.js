import { ASSETS } from "../core/config.js";

export function showHandAt(stage, clientX, clientY) {
  const bounds = stage.getBoundingClientRect();
  const hand = document.createElement("img");
  hand.className = "hand-cursor";
  hand.src = ASSETS.hand;
  hand.alt = "";
  hand.style.left = `${clientX - bounds.left}px`;
  hand.style.top = `${clientY - bounds.top}px`;
  stage.append(hand);
  window.setTimeout(() => hand.remove(), 4000);
}
