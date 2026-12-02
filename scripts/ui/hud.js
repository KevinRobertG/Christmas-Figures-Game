import { ASSETS } from "../core/config.js";
import { formatNumber } from "../core/utils.js";

export function updateHud(player) {
  document.getElementById("player-name").textContent = player.name;
  document.getElementById("profile-name").textContent = player.name;
  document.getElementById("profile-avatar").textContent = player.name.trim().charAt(0).toLocaleUpperCase() || "✦";
  document.getElementById("star-value").textContent = formatNumber(player.stars);
  document.getElementById("money-value").textContent = formatNumber(player.money);
  document.getElementById("round-number").textContent = player.round;
  const shieldCount = Number.isSafeInteger(player.shieldCharges) ? player.shieldCharges : 0;
  const shieldStatus = document.getElementById("shield-status");
  shieldStatus.hidden = shieldCount === 0;
  document.getElementById("shield-value").textContent = String(shieldCount);
}

export function setSoundButton(enabled) {
  const button = document.getElementById("sound-button");
  button.classList.toggle("sound-muted", !enabled);
  button.setAttribute("aria-label", enabled ? "Silenciar sonidos" : "Activar sonidos");
}

export function getCurrencyAsset() {
  return ASSETS.star;
}
