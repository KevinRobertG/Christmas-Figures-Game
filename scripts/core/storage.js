const KEYS = Object.freeze({
  player: "cfg-player-v1",
  players: "cfg-players-v1",
  welcomed: "cfg-welcomed-v1",
  sound: "cfg-sound-v1"
});

function read(key, fallback) {
  const raw = localStorage.getItem(key);
  if (raw === null) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function getCurrentPlayerId() {
  return localStorage.getItem(KEYS.player);
}

export function setCurrentPlayerId(id) {
  localStorage.setItem(KEYS.player, id);
}

export function clearCurrentPlayer() {
  const currentId = getCurrentPlayerId();
  if (currentId) {
    savePlayers(getSavedPlayers().filter((player) => player.id !== currentId));
  }
  localStorage.removeItem(KEYS.player);
}

export function getSavedPlayers() {
  const players = read(KEYS.players, []);
  if (!Array.isArray(players)) return [];

  let removedLegacyRegion = false;
  const cleanedPlayers = players.map((player) => {
    if (!player || typeof player !== "object" || Array.isArray(player)
      || !Object.prototype.hasOwnProperty.call(player, "region")) {
      return player;
    }
    const cleanedPlayer = { ...player };
    delete cleanedPlayer.region;
    removedLegacyRegion = true;
    return cleanedPlayer;
  });
  if (removedLegacyRegion) savePlayers(cleanedPlayers);
  return cleanedPlayers;
}

export function savePlayers(players) {
  localStorage.setItem(KEYS.players, JSON.stringify(players));
}

export function hasSeenWelcome() {
  return localStorage.getItem(KEYS.welcomed) === "true";
}

export function markWelcomeSeen() {
  localStorage.setItem(KEYS.welcomed, "true");
}

export function getSoundEnabled() {
  return read(KEYS.sound, true) === true;
}

export function setSoundEnabled(enabled) {
  localStorage.setItem(KEYS.sound, JSON.stringify(enabled));
}
