import { getCurrentPlayer } from "../core/player.js";
import { CHARACTERS } from "../data/characters.js";
import { RARITIES } from "../data/rarity.js";
import { applyPlayerCosmetic } from "../core/appearance.js";

export function setupInventoryPage() {
  const initialPlayer = getCurrentPlayer();
  if (!initialPlayer) {
    window.location.replace("username.html");
    return;
  }
  applyPlayerCosmetic(initialPlayer);
  const grid = document.getElementById("collection-grid");
  const count = document.getElementById("collection-count");

  function renderCollection() {
    const player = getCurrentPlayer();
    if (!player) {
      window.location.replace("username.html");
      return;
    }
    applyPlayerCosmetic(player);
    const owned = new Set(Array.isArray(player.inventory) ? player.inventory : []);
    const characters = CHARACTERS.filter((character) => !character.damage && owned.has(character.id));
    count.textContent = String(characters.length);
    if (characters.length === 0) {
      const empty = document.createElement("article");
      empty.className = "collection-empty";
      empty.innerHTML = '<span class="empty-gift" aria-hidden="true">✧</span><h2>Tu colección empieza aquí</h2><p>Abre regalos en la partida para descubrir figuras navideñas.</p><a class="button button--primary" href="game.html">Buscar regalos</a>';
      grid.replaceChildren(empty);
      return;
    }

    const cards = characters.map((character) => {
      const rarity = RARITIES[character.rarity];
      const card = document.createElement("article");
      card.className = `collection-card collection-card--${rarity.className}`;
      card.innerHTML = `
        <div class="collection-art"><span class="collection-art-glow" aria-hidden="true"></span><img src="${character.image}" alt="${character.name}" loading="lazy" decoding="async"></div>
        <span class="rarity-pill rarity-pill--${rarity.className}">${rarity.label}</span>
        <h2></h2>
        <p></p>`;
      card.querySelector("h2").textContent = character.name;
      card.querySelector("p").textContent = character.description;
      return card;
    });
    grid.replaceChildren(...cards);
  }

  const onStorage = (event) => {
    if (event.key === "cfg-players-v1") renderCollection();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener("pagehide", () => window.removeEventListener("storage", onStorage), { once: true });
  renderCollection();
}
