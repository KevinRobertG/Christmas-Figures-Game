export const MAX_SHIELD_CHARGES = 5;

export const SHOP_ITEMS = Object.freeze([
  Object.freeze({
    id: "candy-cane",
    type: "cosmetic",
    name: "Bastón de caramelo",
    description: "Un resplandor rojo y blanco para toda la interfaz.",
    price: 1800,
    icon: "🎀"
  }),
  Object.freeze({
    id: "frosted-pine",
    type: "cosmetic",
    name: "Pino nevado",
    description: "Un brillo invernal con tonos de bosque y nieve.",
    price: 2800,
    icon: "🌲"
  }),
  Object.freeze({
    id: "golden-star",
    type: "cosmetic",
    name: "Estrella dorada",
    description: "Destellos dorados para tu aventura navideña.",
    price: 4200,
    icon: "⭐"
  }),
  Object.freeze({
    id: "heart-potion",
    type: "healing",
    name: "Poción de corazón",
    description: "Restaura 25 puntos de vida. Se usa al comprarla.",
    price: 650,
    icon: "❤️"
  }),
  Object.freeze({
    id: "snow-shield",
    type: "shield",
    name: "Escudo de nieve",
    description: "Bloquea el daño del próximo Grinch o elfo.",
    price: 950,
    icon: "🛡️"
  })
]);

export function getShopItem(itemId) {
  return SHOP_ITEMS.find((item) => item.id === itemId) || null;
}

export function isCosmeticId(itemId) {
  return SHOP_ITEMS.some((item) => item.type === "cosmetic" && item.id === itemId);
}
