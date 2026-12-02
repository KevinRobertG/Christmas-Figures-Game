import { compareCounts, createId, normalizeName } from "./utils.js";
import {
  getCurrentPlayerId,
  getSavedPlayers,
  savePlayers,
  setCurrentPlayerId
} from "./storage.js";
import { GAME } from "./config.js";

export function getCurrentPlayer() {
  const id = getCurrentPlayerId();
  if (!id) return null;
  return getSavedPlayers().find((player) => player.id === id) || null;
}

export function savePlayer(player) {
  const players = getSavedPlayers();
  const index = players.findIndex((entry) => entry.id === player.id);
  const saved = { ...player, updatedAt: Date.now() };
  if (index === -1) players.push(saved);
  else players[index] = saved;
  savePlayers(players);
  setCurrentPlayerId(saved.id);
  return saved;
}

export function createOrRenamePlayer(rawName) {
  const name = normalizeName(rawName);
  const current = getCurrentPlayer();
  if (current) return savePlayer({ ...current, name });

  const players = getSavedPlayers();
  const existing = players.find((player) => player.name.toLocaleLowerCase() === name.toLocaleLowerCase());
  if (existing) return savePlayer({ ...existing, name });

  return savePlayer({
    id: createId(),
    name,
    stars: 0,
    money: 0,
    health: GAME.maxHealth,
    round: 1,
    inventory: [],
    cosmetics: [],
    activeCosmetic: "classic",
    shieldCharges: 0
  });
}

export function getLocalLeaderboard() {
  return getSavedPlayers()
    .filter((player) => compareCounts(player.stars, GAME.leaderboardMinimum) > 0)
    .sort((left, right) => compareCounts(right.stars, left.stars) || left.name.localeCompare(right.name))
    .slice(0, 10);
}
