import { getCurrentPlayer } from "./player.js";
import { isCosmeticId } from "../data/shop.js";

export function applyPlayerCosmetic(player = getCurrentPlayer()) {
  const activeCosmetic = player?.activeCosmetic;
  const ownedCosmetics = Array.isArray(player?.cosmetics) ? player.cosmetics : [];
  document.body.dataset.cosmetic = isCosmeticId(activeCosmetic) && ownedCosmetics.includes(activeCosmetic)
    ? activeCosmetic
    : "classic";
}
