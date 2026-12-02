import { GAME, FALL_DURATIONS } from "../core/config.js";
import { chooseCharacter, getCharacterReward } from "../data/rewards.js";

const MAX_COUNT = 10n ** 100n - 1n;

function storedCount(value) {
  if (typeof value === "string" && /^\d{1,100}$/.test(value)) return BigInt(value);
  if (Number.isSafeInteger(value) && value >= 0) return BigInt(value);
  return 0n;
}

function addCount(value, amount) {
  const total = storedCount(value) + BigInt(amount);
  return (total > MAX_COUNT ? MAX_COUNT : total).toString();
}

export function chooseSpawnKind(roll) {
  if (roll < GAME.diamondChance) return "diamond";
  if (roll < GAME.diamondChance + GAME.snowGiftChance) return "snowGift";
  return "gift";
}

export function getFallDuration(kind, round) {
  const baseDuration = FALL_DURATIONS[kind];
  if (!baseDuration) throw new Error(`Tipo de objeto desconocido: ${kind}`);
  const difficulty = round < 6 ? 1 : Math.min(1 + (round - 5) * 0.045, 1.27);
  return baseDuration / difficulty;
}

export function applyCollection(player, kind) {
  if (kind === "diamond") {
    return {
      kind,
      player: { ...player, money: addCount(player.money, 300) },
      reward: { stars: 0, money: 300 },
      character: null,
      characterId: null,
      damage: 0,
      roundEnded: false
    };
  }
  if (kind !== "gift" && kind !== "snowGift") {
    throw new Error(`Tipo de objeto desconocido: ${kind}`);
  }

  const character = chooseCharacter(kind === "snowGift");
  const reward = getCharacterReward(character);
  const inventory = Array.isArray(player.inventory) ? player.inventory : [];
  const nextPlayer = {
    ...player,
    stars: addCount(player.stars, reward.stars),
    money: addCount(player.money, reward.money),
    inventory: character.damage || inventory.includes(character.id)
      ? inventory
      : [...inventory, character.id]
  };
  const incomingDamage = character.damage || 0;
  const damageBlocked = incomingDamage > 0 && nextPlayer.shieldCharges > 0;
  const damage = damageBlocked ? 0 : incomingDamage;
  let roundEnded = false;

  if (damageBlocked) {
    nextPlayer.shieldCharges -= 1;
  } else if (damage > 0) {
    nextPlayer.health = Math.max(0, nextPlayer.health - damage);
    if (nextPlayer.health === 0) {
      nextPlayer.health = GAME.maxHealth;
      nextPlayer.round += 1;
      roundEnded = true;
    }
  }

  return {
    kind,
    player: nextPlayer,
    reward,
    character,
    characterId: character.id,
    damage,
    damageBlocked,
    roundEnded
  };
}
