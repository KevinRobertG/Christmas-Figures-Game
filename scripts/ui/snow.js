import { ASSETS } from "../core/config.js";
import { randomBetween } from "../core/random.js";

export function createSnowfall(layer, count = 27) {
  const flakes = document.createDocumentFragment();
  for (let index = 0; index < count; index += 1) {
    const flake = document.createElement("img");
    flake.className = "snowflake";
    flake.src = ASSETS.snowflake;
    flake.alt = "";
    flake.style.left = `${randomBetween(0, 100)}%`;
    flake.style.setProperty("--flake-size", `${randomBetween(8, 17)}px`);
    flake.style.setProperty("--flake-opacity", randomBetween(0.28, 0.68).toFixed(2));
    flake.style.setProperty("--flake-duration", `${randomBetween(17, 29)}s`);
    flake.style.setProperty("--flake-delay", `${randomBetween(-26, 0)}s`);
    flake.style.setProperty("--drift", `${randomBetween(-46, 46)}px`);
    flakes.append(flake);
  }
  layer.append(flakes);
}
