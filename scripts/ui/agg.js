import { getCurrentPlayer } from "../core/player.js";
import { applyPlayerCosmetic } from "../core/appearance.js";
import {
  acceptFriendRequest,
  loadFriendships,
  searchPlayers,
  sendFriendRequest,
  removeFriendship
} from "../firebase/firebase.js";
import { getFirebaseErrorMessage } from "../firebase/firebase-diagnostics.js";
import { createPlayerSummary, createSocialButton } from "./social-view.js";

export function setupAddFriendsPage() {
  const currentPlayer = getCurrentPlayer();
  if (!currentPlayer) {
    window.location.replace("username.html");
    return;
  }
  applyPlayerCosmetic(currentPlayer);

  const searchInput = document.getElementById("player-search");
  const results = document.getElementById("player-results");
  const status = document.getElementById("search-status");
  let debounceTimer = null;
  let requestVersion = 0;

  async function runSearch() {
    const version = ++requestVersion;
    const prefix = searchInput.value.trim();
    results.replaceChildren();
    if (prefix.length < 2) {
      status.textContent = "Escribe al menos 2 caracteres para buscar.";
      return;
    }

    status.textContent = "Buscando jugadores…";
    try {
      const [players, friendships] = await Promise.all([
        searchPlayers(prefix),
        loadFriendships()
      ]);
      if (version !== requestVersion) return;

      const relationships = new Map();
      for (const friendship of friendships) {
        const otherUid = friendship.senderUid === currentPlayer.id
          ? friendship.recipientUid
          : friendship.senderUid;
        relationships.set(otherUid, friendship);
      }
      if (players.length === 0) {
        status.textContent = "No encontramos jugadores con ese nombre.";
        return;
      }

      for (const player of players) {
        const { card, actions } = createPlayerSummary(player);
        const friendship = relationships.get(player.id);
        let button;
        if (!friendship) {
          button = createSocialButton("Agregar", "send", "button button--primary");
        } else if (friendship.status === "accepted") {
          button = createSocialButton("Amigos", "none");
          button.disabled = true;
        } else if (friendship.senderUid === currentPlayer.id) {
          button = createSocialButton("Cancelar solicitud", "remove");
        } else {
          button = createSocialButton("Aceptar solicitud", "accept", "button button--primary");
        }
        button.dataset.playerUid = player.id;
        if (friendship) button.dataset.friendshipId = friendship.id;
        actions.append(button);
        results.append(card);
      }
      status.textContent = `${players.length} jugador(es) encontrado(s).`;
    } catch (error) {
      if (version !== requestVersion) return;
      console.error("No se pudo buscar jugadores.", error);
      status.textContent = getFirebaseErrorMessage(error, "No se pudo completar la búsqueda.");
    }
  }

  searchInput.addEventListener("input", () => {
    window.clearTimeout(debounceTimer);
    debounceTimer = window.setTimeout(() => void runSearch(), 280);
  });
  results.addEventListener("click", async (event) => {
    const button = event.target.closest("button[data-social-action]");
    if (!button || button.disabled || button.dataset.socialAction === "none") return;
    button.disabled = true;
    status.textContent = "";
    try {
      const action = button.dataset.socialAction;
      if (action === "send") await sendFriendRequest(button.dataset.playerUid);
      if (action === "accept") await acceptFriendRequest(button.dataset.friendshipId);
      if (action === "remove") await removeFriendship(button.dataset.friendshipId);
      await runSearch();
    } catch (error) {
      console.error("No se pudo actualizar la solicitud de amistad.", error);
      status.textContent = getFirebaseErrorMessage(error, "No se pudo actualizar la solicitud.");
      button.disabled = false;
    }
  });

  status.textContent = "Escribe al menos 2 caracteres para buscar.";
}
