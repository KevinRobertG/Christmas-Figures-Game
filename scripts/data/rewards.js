import { GAME } from "../core/config.js";
import { chooseWeighted } from "../core/random.js";
import { getCharactersForRarity } from "./characters.js";
import { GIFT_RARITY_WEIGHTS, SNOW_GIFT_RARITY_WEIGHTS } from "./rarity.js";

export function chooseCharacter(isSnowGift) {
  const weights = isSnowGift ? SNOW_GIFT_RARITY_WEIGHTS : GIFT_RARITY_WEIGHTS;
  const rarity = chooseWeighted(weights);
  const available = getCharactersForRarity(rarity);
  return available[Math.floor(Math.random() * available.length)];
}

export function getCharacterReward(character) {
  return GAME.rarityRewards[character.rarity];
}
