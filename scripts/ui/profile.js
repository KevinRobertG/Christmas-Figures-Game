import { getCurrentPlayer, savePlayer } from "../core/player.js";
import { formatNumber } from "../core/utils.js";
import { applyPlayerCosmetic } from "../core/appearance.js";
import {
  acceptFriendRequest,
  loadFriendship,
  loadPlayerProfile,
  removeFriendship,
  sendFriendRequest,
  updateOwnProfile
} from "../firebase/firebase.js";
import { getFirebaseErrorMessage } from "../firebase/firebase-diagnostics.js";
import { createSocialButton } from "./social-view.js";

export function setupProfilePage() {
  const currentPlayer = getCurrentPlayer();
  if (!currentPlayer) {
    window.location.replace("username.html");
    return;
  }
  applyPlayerCosmetic(currentPlayer);

  const targetUid = new URLSearchParams(window.location.search).get("uid") || currentPlayer.id;
  const isOwnProfile = targetUid === currentPlayer.id;
  const profileName = document.getElementById("profile-name-view");
  const profileDescription = document.getElementById("profile-description-view");
  const profileUid = document.getElementById("profile-uid");
  const profileStats = document.getElementById("profile-stats");
  const editForm = document.getElementById("profile-edit-form");
  const nameInput = document.getElementById("profile-name-input");
  const descriptionInput = document.getElementById("profile-description-input");
  const descriptionCount = document.getElementById("profile-description-count");
  const friendActions = document.getElementById("profile-friend-actions");
  const status = document.getElementById("profile-status");
  const saveButton = document.getElementById("profile-save");

  function renderProfile(player) {
    profileName.textContent = player.name;
    profileDescription.textContent = player.description || "Este jugador aún no ha escrito una descripción.";
    profileUid.textContent = player.id;
    profileStats.replaceChildren();
    const stats = [
      ["Estrellas", formatNumber(player.stars)],
      ["Ronda", formatNumber(player.round)],
      ["Figuras", formatNumber(player.collectionCount)]
    ];
    for (const [label, value] of stats) {
      const item = document.createElement("span");
      item.className = "social-stat";
      const caption = document.createElement("small");
      caption.textContent = label;
      const content = document.createElement("strong");
      content.textContent = value;
      item.append(caption, content);
      profileStats.append(item);
    }
  }

  async function renderFriendActions() {
    friendActions.replaceChildren();
    const friendship = await loadFriendship(targetUid);
    if (!friendship) {
      friendActions.append(createSocialButton("Enviar solicitud", "send", "button button--primary"));
      return;
    }
    if (friendship.status === "accepted") {
      friendActions.append(createSocialButton("Quitar amigo", "remove"));
    } else if (friendship.senderUid === currentPlayer.id) {
      friendActions.append(createSocialButton("Cancelar solicitud", "remove"));
    } else {
      friendActions.append(
        createSocialButton("Aceptar solicitud", "accept", "button button--primary"),
        createSocialButton("Rechazar", "remove")
      );
    }
  }

  async function loadProfile() {
    status.textContent = "Cargando perfil…";
    try {
      const profile = await loadPlayerProfile(targetUid);
      if (!profile) {
        status.textContent = "No se encontró ese perfil.";
        return;
      }
      renderProfile(profile);
      if (isOwnProfile) {
        nameInput.value = profile.name;
        descriptionInput.value = profile.description;
        descriptionCount.textContent = String(profile.description.length);
      } else {
        await renderFriendActions();
      }
      status.textContent = "";
    } catch (error) {
      console.error("No se pudo cargar el perfil.", error);
      status.textContent = getFirebaseErrorMessage(error, "No se pudo cargar el perfil.");
    }
  }

  editForm.hidden = !isOwnProfile;
  friendActions.hidden = isOwnProfile;
  descriptionInput.addEventListener("input", () => {
    descriptionCount.textContent = String(descriptionInput.value.length);
  });
  editForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    saveButton.disabled = true;
    status.textContent = "";
    try {
      const updatedPlayer = await updateOwnProfile(nameInput.value, descriptionInput.value);
      savePlayer(updatedPlayer);
      renderProfile({
        ...updatedPlayer,
        collectionCount: Array.isArray(updatedPlayer.inventory) ? updatedPlayer.inventory.length : 0
      });
      status.textContent = "Perfil actualizado.";
    } catch (error) {
      console.error("No se pudo guardar el perfil.", error);
      status.textContent = getFirebaseErrorMessage(error, "No se pudo guardar el perfil.");
    } finally {
      saveButton.disabled = false;
    }
  });
  friendActions.addEventListener("click", async (event) => {
    const button = event.target.closest("button[data-social-action]");
    if (!button || button.disabled) return;
    button.disabled = true;
    status.textContent = "";
    try {
      if (button.dataset.socialAction === "send") await sendFriendRequest(targetUid);
      if (button.dataset.socialAction === "accept") {
        const friendship = await loadFriendship(targetUid);
        if (friendship) await acceptFriendRequest(friendship.id);
      }
      if (button.dataset.socialAction === "remove") {
        const friendship = await loadFriendship(targetUid);
        if (friendship) await removeFriendship(friendship.id);
      }
      await renderFriendActions();
      status.textContent = "La lista de amigos se actualizó.";
    } catch (error) {
      console.error("No se pudo actualizar la amistad.", error);
      status.textContent = getFirebaseErrorMessage(error, "No se pudo actualizar la amistad.");
      button.disabled = false;
    }
  });

  void loadProfile();
}
