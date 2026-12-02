import { getCurrentPlayer } from "../core/player.js";
import { applyPlayerCosmetic } from "../core/appearance.js";
import {
  acceptFriendRequest,
  loadFriendships,
  loadPlayerProfile,
  removeFriendship
} from "../firebase/firebase.js";
import { getFirebaseErrorMessage } from "../firebase/firebase-diagnostics.js";
import {
  createPlayerSummary,
  createSocialButton,
  createSocialEmpty,
  getOtherFriendUid
} from "./social-view.js";

export function setupFriendsPage() {
  const currentPlayer = getCurrentPlayer();
  if (!currentPlayer) {
    window.location.replace("username.html");
    return;
  }
  applyPlayerCosmetic(currentPlayer);

  const incomingList = document.getElementById("friends-incoming");
  const outgoingList = document.getElementById("friends-outgoing");
  const acceptedList = document.getElementById("friends-accepted");
  const status = document.getElementById("friends-status");
  const refreshButton = document.getElementById("friends-refresh");

  function addEmptyState(list, message) {
    list.replaceChildren(createSocialEmpty(message));
  }

  async function render() {
    refreshButton.disabled = true;
    status.textContent = "Cargando tus amistades…";
    addEmptyState(incomingList, "No tienes solicitudes pendientes.");
    addEmptyState(outgoingList, "No has enviado solicitudes pendientes.");
    addEmptyState(acceptedList, "Aún no tienes amigos agregados.");
    try {
      const friendships = await loadFriendships();
      const entries = await Promise.all(friendships.map(async (friendship) => {
        const otherUid = getOtherFriendUid(friendship, currentPlayer.id);
        const profile = await loadPlayerProfile(otherUid);
        return {
          friendship,
          player: profile || {
            id: otherUid,
            name: "Cuenta no disponible",
            description: "",
            stars: "0",
            round: 1,
            collectionCount: 0
          }
        };
      }));
      incomingList.replaceChildren();
      outgoingList.replaceChildren();
      acceptedList.replaceChildren();
      let incomingCount = 0;
      let outgoingCount = 0;
      let acceptedCount = 0;

      for (const { friendship, player } of entries) {
        const { card, actions } = createPlayerSummary(player);
        if (friendship.status === "accepted") {
          acceptedCount += 1;
          actions.append(createSocialButton("Quitar amigo", "remove", "button button--secondary"));
          card.dataset.friendshipId = friendship.id;
          acceptedList.append(card);
        } else if (friendship.recipientUid === currentPlayer.id) {
          incomingCount += 1;
          actions.append(
            createSocialButton("Aceptar", "accept", "button button--primary"),
            createSocialButton("Rechazar", "remove", "button button--secondary")
          );
          card.dataset.friendshipId = friendship.id;
          incomingList.append(card);
        } else {
          outgoingCount += 1;
          actions.append(createSocialButton("Cancelar solicitud", "remove", "button button--secondary"));
          card.dataset.friendshipId = friendship.id;
          outgoingList.append(card);
        }
      }

      if (!incomingCount) addEmptyState(incomingList, "No tienes solicitudes pendientes.");
      if (!outgoingCount) addEmptyState(outgoingList, "No has enviado solicitudes pendientes.");
      if (!acceptedCount) addEmptyState(acceptedList, "Aún no tienes amigos agregados.");
      status.textContent = "";
    } catch (error) {
      console.error("No se pudieron cargar las amistades.", error);
      status.textContent = getFirebaseErrorMessage(error, "No se pudieron cargar tus amistades.");
    } finally {
      refreshButton.disabled = false;
    }
  }

  document.querySelectorAll("[data-friendship-list]").forEach((list) => {
    list.addEventListener("click", async (event) => {
      const button = event.target.closest("button[data-social-action]");
      if (!button || button.disabled) return;
      const card = button.closest("[data-friendship-id]");
      if (!card) return;
      button.disabled = true;
      status.textContent = "";
      try {
        if (button.dataset.socialAction === "accept") {
          await acceptFriendRequest(card.dataset.friendshipId);
        } else {
          await removeFriendship(card.dataset.friendshipId);
        }
        await render();
      } catch (error) {
        console.error("No se pudo gestionar la solicitud.", error);
        status.textContent = getFirebaseErrorMessage(error, "No se pudo gestionar la solicitud.");
        button.disabled = false;
      }
    });
  });
  refreshButton.addEventListener("click", () => void render());
  void render();
}
