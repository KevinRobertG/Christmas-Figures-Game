import { getCurrentPlayer, savePlayer } from "../core/player.js";
import { GAME } from "../core/config.js";
import { compareCounts, formatNumber } from "../core/utils.js";
import { applyPlayerCosmetic } from "../core/appearance.js";
import { getFirebaseErrorMessage } from "../firebase/firebase-diagnostics.js";
import { purchaseShopItem, setActiveCosmetic } from "../firebase/firebase.js";
import { MAX_SHIELD_CHARGES, SHOP_ITEMS } from "../data/shop.js";

function createShopCard(item, player) {
  const card = document.createElement("article");
  card.className = `shop-item shop-item--${item.type}`;

  const icon = document.createElement("span");
  icon.className = "shop-item-icon";
  icon.setAttribute("aria-hidden", "true");
  icon.textContent = item.icon;

  const title = document.createElement("h3");
  title.textContent = item.name;

  const description = document.createElement("p");
  description.className = "shop-item-description";
  description.textContent = item.description;

  const price = document.createElement("p");
  price.className = "shop-item-price";
  const coinIcon = document.createElement("img");
  coinIcon.src = "assets/items/money.png";
  coinIcon.alt = "";
  const priceText = document.createElement("span");
  priceText.textContent = `${formatNumber(item.price)} monedas`;
  price.append(coinIcon, priceText);

  const button = document.createElement("button");
  button.type = "button";
  button.dataset.shopItemId = item.id;

  const owned = Array.isArray(player.cosmetics) && player.cosmetics.includes(item.id);
  const isActive = player.activeCosmetic === item.id;
  const canAfford = compareCounts(player.money, item.price) >= 0;
  let unavailableReason = "";

  if (item.type === "cosmetic") {
    button.className = "button button--secondary";
    if (isActive) {
      button.textContent = "Equipado";
      button.disabled = true;
    } else if (owned) {
      button.dataset.shopAction = "equip";
      button.textContent = "Equipar";
    } else {
      button.dataset.shopAction = "buy";
      button.textContent = "Comprar";
      if (!canAfford) unavailableReason = "No tienes suficientes monedas.";
    }
  } else {
    button.className = "button button--primary";
    button.dataset.shopAction = "buy";
    button.textContent = "Comprar";
    if (item.type === "healing" && player.health >= GAME.maxHealth) {
      unavailableReason = "Ya tienes toda la vida.";
    }
    if (item.type === "shield" && player.shieldCharges >= MAX_SHIELD_CHARGES) {
      unavailableReason = "Ya tienes el máximo de escudos.";
    }
    if (!unavailableReason && !canAfford) unavailableReason = "No tienes suficientes monedas.";
  }

  if (unavailableReason) {
    button.disabled = true;
    button.title = unavailableReason;
  }
  card.append(icon, title, description, price, button);
  return card;
}

export function setupShopPage() {
  let player = getCurrentPlayer();
  if (!player) {
    window.location.replace("username.html");
    return;
  }
  applyPlayerCosmetic(player);

  const status = document.getElementById("shop-status");
  const cosmeticsGrid = document.getElementById("shop-cosmetics-grid");
  const boostsGrid = document.getElementById("shop-boosts-grid");
  const classicButton = document.getElementById("shop-classic");

  function render() {
    document.getElementById("shop-balance").textContent = formatNumber(player.money);
    document.getElementById("shop-shield-count").textContent = String(player.shieldCharges || 0);
    cosmeticsGrid.replaceChildren(
      ...SHOP_ITEMS
        .filter((item) => item.type === "cosmetic")
        .map((item) => createShopCard(item, player))
    );
    boostsGrid.replaceChildren(
      ...SHOP_ITEMS
        .filter((item) => item.type !== "cosmetic")
        .map((item) => createShopCard(item, player))
    );
    classicButton.disabled = !player.activeCosmetic || player.activeCosmetic === "classic";
  }

  async function performAction(button, action, itemId) {
    button.disabled = true;
    status.textContent = "";
    try {
      const updatedPlayer = action === "equip"
        ? await setActiveCosmetic(itemId)
        : (await purchaseShopItem(itemId)).player;
      player = savePlayer(updatedPlayer);
      applyPlayerCosmetic(player);
      render();
      status.textContent = action === "equip"
        ? "Diseño equipado."
        : "Compra aplicada y guardada en tu cuenta.";
    } catch (error) {
      console.error("No se pudo completar la operación de la tienda.", error);
      status.textContent = getFirebaseErrorMessage(error, error.message || "No se pudo completar la operación.");
      render();
    }
  }

  cosmeticsGrid.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-shop-action]");
    if (!button || button.disabled) return;
    void performAction(button, button.dataset.shopAction, button.dataset.shopItemId);
  });
  boostsGrid.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-shop-action]");
    if (!button || button.disabled) return;
    void performAction(button, "buy", button.dataset.shopItemId);
  });
  classicButton.addEventListener("click", async () => {
    classicButton.disabled = true;
    status.textContent = "";
    try {
      player = savePlayer(await setActiveCosmetic("classic"));
      applyPlayerCosmetic(player);
      render();
      status.textContent = "Diseño clásico equipado.";
    } catch (error) {
      console.error("No se pudo cambiar el diseño.", error);
      status.textContent = getFirebaseErrorMessage(error, error.message || "No se pudo cambiar el diseño.");
      render();
    }
  });

  render();
}
