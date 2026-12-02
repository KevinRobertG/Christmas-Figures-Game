import { getCurrentPlayer, savePlayer } from "../core/player.js";
import { applyPlayerCosmetic } from "../core/appearance.js";
import { CHARACTERS } from "../data/characters.js";
import { formatNumber } from "../core/utils.js";
import {
  claimGift,
  declineGift,
  listAcceptedFriends,
  refundDeclinedGift,
  sendGift,
  startPresence,
  subscribeGifts
} from "../firebase/social-live.js";
import { loadPlayerProfile } from "../firebase/firebase.js";
import { getFirebaseErrorMessage } from "../firebase/firebase-diagnostics.js";

const characterNames = new Map(CHARACTERS.map((character) => [character.id, character.name]));

export function setupGiftPage() {
  const initialPlayer = getCurrentPlayer();
  if (!initialPlayer) {
    window.location.replace("username.html");
    return;
  }
  applyPlayerCosmetic(initialPlayer);

  const form = document.getElementById("gift-form");
  const friendSelect = document.getElementById("gift-recipient");
  const kindSelect = document.getElementById("gift-kind");
  const amountInput = document.getElementById("gift-amount");
  const itemSelect = document.getElementById("gift-item");
  const amountLabel = document.getElementById("gift-amount-label");
  const itemLabel = document.getElementById("gift-item-label");
  const formStatus = document.getElementById("gift-form-status");
  const feedStatus = document.getElementById("gift-feed-status");
  const submitButton = document.getElementById("gift-submit");
  const receivedList = document.getElementById("gifts-received");
  const sentList = document.getElementById("gifts-sent");
  let player = initialPlayer;
  let unsubscribeGifts = null;
  let disposed = false;
  const stopPresence = startPresence();

  function populateItems(select) {
    const owned = Array.isArray(player.inventory) ? player.inventory : [];
    select.replaceChildren();
    owned.forEach((id) => {
      const option = document.createElement("option");
      option.value = id;
      option.textContent = characterNames.get(id) || id;
      select.append(option);
    });
  }

  function updateGiftFields() {
    const isCharacter = kindSelect.value === "character";
    amountLabel.hidden = isCharacter;
    amountInput.hidden = isCharacter;
    amountInput.required = !isCharacter;
    itemLabel.hidden = !isCharacter;
    itemSelect.hidden = !isCharacter;
    itemSelect.required = isCharacter;
    if (kindSelect.value === "stars") amountLabel.textContent = "Cantidad de estrellas";
    else if (kindSelect.value === "money") amountLabel.textContent = "Cantidad de monedas";
    populateItems(itemSelect);
    if (isCharacter && itemSelect.options.length === 0) {
      formStatus.textContent = "No tienes figuras disponibles para regalar.";
      submitButton.disabled = true;
    } else {
      submitButton.disabled = friendSelect.options.length <= 1;
    }
  }

  function describeGift(gift) {
    if (gift.kind === "character") return characterNames.get(gift.itemId) || "Figura";
    const label = gift.kind === "stars" ? "estrellas" : "monedas";
    return `${formatNumber(gift.amount)} ${label}`;
  }

  function createGiftCard(gift, direction) {
    const card = document.createElement("article");
    card.className = "social-feed-card";
    const copy = document.createElement("div");
    copy.className = "social-feed-copy";
    const heading = document.createElement("h3");
    heading.textContent = direction === "received"
      ? `Regalo de ${gift.senderUid}`
      : `Para ${gift.recipientUid}`;
    const detail = document.createElement("p");
    detail.textContent = `${describeGift(gift)} · ${gift.status === "pending" ? "Pendiente" : gift.status}`;
    copy.append(heading, detail);
    card.append(copy);
    const actions = document.createElement("div");
    actions.className = "social-card-actions";
    if (direction === "received" && gift.status === "pending") {
      actions.append(
        createActionButton("Aceptar regalo", "claim", gift.id, "button button--primary"),
        createActionButton("Rechazar", "decline", gift.id)
      );
    }
    if (direction === "sent" && gift.status === "declined") {
      actions.append(createActionButton("Recuperar regalo", "refund", gift.id, "button button--primary"));
    }
    if (actions.children.length) card.append(actions);
    return card;
  }

  function createActionButton(label, action, giftId, className = "button button--secondary") {
    const button = document.createElement("button");
    button.type = "button";
    button.className = className;
    button.dataset.giftAction = action;
    button.dataset.giftId = giftId;
    button.textContent = label;
    return button;
  }

  function renderGiftList(container, entries, direction) {
    const cards = entries.map((gift) => createGiftCard(gift, direction));
    if (cards.length) container.replaceChildren(...cards);
    else {
      const empty = document.createElement("p");
      empty.className = "social-empty";
      empty.textContent = direction === "received"
        ? "No tienes regalos pendientes."
        : "Aún no has enviado regalos.";
      container.replaceChildren(empty);
    }
  }

  async function loadFriends() {
    const relationships = await listAcceptedFriends();
    const friends = await Promise.all(relationships.map(async (relationship) => ({
      uid: relationship.uid,
      profile: await loadPlayerProfile(relationship.uid)
    })));
    friendSelect.replaceChildren(new Option("Selecciona un amigo", ""));
    friends.filter((friend) => friend.profile).forEach(({ uid, profile }) => {
      const option = document.createElement("option");
      option.value = uid;
      option.textContent = profile.name;
      friendSelect.append(option);
    });
    if (friendSelect.options.length === 1) {
      friendSelect.options[0].textContent = "Agrega amigos para enviar regalos";
    }
    submitButton.disabled = friendSelect.options.length <= 1;
  }

  kindSelect.addEventListener("change", updateGiftFields);
  friendSelect.addEventListener("change", updateGiftFields);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    submitButton.disabled = true;
    formStatus.textContent = "";
    try {
      const gift = kindSelect.value === "character"
        ? { kind: "character", itemId: itemSelect.value }
        : { kind: kindSelect.value, amount: amountInput.value };
      const result = await sendGift(friendSelect.value, gift);
      player = savePlayer(result.player);
      formStatus.textContent = "Regalo enviado. Tu amigo podrá aceptarlo cuando abra su bandeja.";
      form.reset();
      kindSelect.value = "money";
      updateGiftFields();
    } catch (error) {
      console.error("No se pudo enviar el regalo.", error);
      formStatus.textContent = getFirebaseErrorMessage(error, error.message || "No se pudo enviar el regalo.");
    } finally {
      submitButton.disabled = friendSelect.options.length <= 1;
    }
  });

  [receivedList, sentList].forEach((list) => {
    list.addEventListener("click", async (event) => {
      const button = event.target.closest("button[data-gift-action]");
      if (!button || button.disabled) return;
      button.disabled = true;
      formStatus.textContent = "";
      try {
        let updatedPlayer = null;
        if (button.dataset.giftAction === "claim") updatedPlayer = await claimGift(button.dataset.giftId);
        if (button.dataset.giftAction === "decline") await declineGift(button.dataset.giftId);
        if (button.dataset.giftAction === "refund") updatedPlayer = await refundDeclinedGift(button.dataset.giftId);
        if (updatedPlayer) player = savePlayer(updatedPlayer);
      } catch (error) {
        console.error("No se pudo gestionar el regalo.", error);
        formStatus.textContent = getFirebaseErrorMessage(error, error.message || "No se pudo gestionar el regalo.");
        button.disabled = false;
      }
    });
  });

  void loadFriends().catch((error) => {
    console.error("No se pudieron cargar los amigos para regalar.", error);
    formStatus.textContent = getFirebaseErrorMessage(error, "No se pudieron cargar tus amigos.");
    friendSelect.replaceChildren(new Option("No se pudieron cargar los amigos", ""));
    submitButton.disabled = true;
  });
  void subscribeGifts(({ received, sent }) => {
    renderGiftList(receivedList, received, "received");
    renderGiftList(sentList, sent, "sent");
  }, (error) => {
    console.error("No se pudieron actualizar los regalos.", error);
    feedStatus.textContent = getFirebaseErrorMessage(error, "No se pudieron actualizar tus regalos.");
  }).then((unsubscribe) => {
    if (disposed) unsubscribe();
    else unsubscribeGifts = unsubscribe;
  }).catch((error) => {
    console.error("No se pudo conectar con los regalos.", error);
    feedStatus.textContent = getFirebaseErrorMessage(error, "No se pudo conectar con tus regalos.");
  });
  updateGiftFields();
  window.addEventListener("pagehide", () => {
    disposed = true;
    if (unsubscribeGifts) unsubscribeGifts();
    stopPresence();
  }, { once: true });
}
