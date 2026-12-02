export const RARITIES = Object.freeze({
  common: Object.freeze({ label: "Común", className: "common" }),
  rare: Object.freeze({ label: "Raro", className: "rare" }),
  epic: Object.freeze({ label: "Épico", className: "epic" }),
  legendary: Object.freeze({ label: "Legendario", className: "legendary" }),
  secret: Object.freeze({ label: "Secreto", className: "secret" }),
  divine: Object.freeze({ label: "Divino", className: "divine" })
});

export const GIFT_RARITY_WEIGHTS = Object.freeze([
  { value: "common", weight: 56 },
  { value: "rare", weight: 25 },
  { value: "epic", weight: 12 },
  { value: "legendary", weight: 4 },
  { value: "secret", weight: 1 },
  { value: "divine", weight: 2 }
]);

export const SNOW_GIFT_RARITY_WEIGHTS = Object.freeze([
  { value: "epic", weight: 70 },
  { value: "legendary", weight: 30 }
]);
