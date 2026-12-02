import { hasSeenWelcome, markWelcomeSeen } from "./storage.js";
import { getCurrentPlayer } from "./player.js";

export function getWelcomeDestination() {
  if (!hasSeenWelcome()) return null;
  return getCurrentPlayer() ? "game.html" : "username.html";
}

export function continueFromWelcome() {
  markWelcomeSeen();
}

export function goToGame() {
  window.location.assign("game.html");
}
