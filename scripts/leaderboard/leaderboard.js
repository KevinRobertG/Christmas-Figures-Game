import { GAME } from "../core/config.js";
import { getLocalLeaderboard } from "../core/player.js";
import { compareCounts } from "../core/utils.js";
import { loadRemoteLeaderboard } from "../firebase/firebase.js";

export function getTopLeaderboard(players) {
  return players
    .filter((player) => compareCounts(player.stars, GAME.leaderboardMinimum) > 0)
    .sort((left, right) => compareCounts(right.stars, left.stars) || left.name.localeCompare(right.name))
    .slice(0, 10);
}

export async function getLeaderboard() {
  const remotePlayers = await loadRemoteLeaderboard();
  if (remotePlayers === null) return { players: getLocalLeaderboard(), source: "local" };
  return { players: getTopLeaderboard(remotePlayers), source: "global" };
}
