import { continueFromWelcome, getWelcomeDestination } from "../core/navigation.js";

export function setupWelcomePage() {
  const destination = getWelcomeDestination();
  if (destination) {
    window.location.replace(destination);
    return;
  }
  document.querySelector(".welcome-cta").addEventListener("click", continueFromWelcome);
}
