import { getCurrentPlayer } from "../core/player.js";
import { applyPlayerCosmetic } from "../core/appearance.js";
import { loadPlayerProfile } from "../firebase/firebase.js";
import {
  listAcceptedFriends,
  sendChatMessage,
  setChatTyping,
  startPresence,
  subscribeChatMessages,
  subscribeChatTyping,
  subscribeFriendPresence
} from "../firebase/social-live.js";
import { getFirebaseErrorMessage } from "../firebase/firebase-diagnostics.js";

const presenceRefreshMs = 30000;

export function setupChatPage() {
  const player = getCurrentPlayer();
  if (!player) {
    window.location.replace("username.html");
    return;
  }
  applyPlayerCosmetic(player);

  const contacts = document.getElementById("chat-contacts");
  const contactStatus = document.getElementById("chat-contact-status");
  const friendCount = document.getElementById("chat-friend-count");
  const friendName = document.getElementById("chat-friend-name");
  const presenceLabel = document.getElementById("chat-friend-presence");
  const typingLabel = document.getElementById("chat-typing");
  const messages = document.getElementById("chat-messages");
  const form = document.getElementById("chat-form");
  const input = document.getElementById("chat-message-input");
  const sendButton = document.getElementById("chat-send");
  const stopPresence = startPresence();
  let selectedFriend = null;
  let conversationUnsubscriptions = [];
  let presenceState = { online: false, lastSeen: 0 };
  let typing = false;
  let typingTimer = null;
  let presenceTimer = null;
  let loadingVersion = 0;
  let disposed = false;

  function showError(error, fallback) {
    console.error(fallback, error);
    contactStatus.textContent = getFirebaseErrorMessage(error, fallback);
  }

  function updatePresenceLabel() {
    if (!selectedFriend) {
      presenceLabel.textContent = "Tus conversaciones son privadas.";
      return;
    }
    if (presenceState.online && Date.now() - presenceState.lastSeen < 120000) {
      presenceLabel.textContent = "En línea";
    } else if (presenceState.lastSeen) {
      const minutes = Math.max(1, Math.floor((Date.now() - presenceState.lastSeen) / 60000));
      presenceLabel.textContent = `Desconectado · visto hace ${minutes} min`;
    } else {
      presenceLabel.textContent = "Desconectado";
    }
  }

  function stopConversation() {
    conversationUnsubscriptions.forEach((unsubscribe) => unsubscribe());
    conversationUnsubscriptions = [];
    if (typingTimer !== null) window.clearTimeout(typingTimer);
    if (presenceTimer !== null) window.clearInterval(presenceTimer);
    typingTimer = null;
    presenceTimer = null;
    if (typing && selectedFriend) {
      void setChatTyping(selectedFriend.uid, false).catch((error) => {
        console.error("No se pudo actualizar el estado de escritura.", error);
      });
    }
    typing = false;
  }

  function createMessage(message) {
    const article = document.createElement("article");
    article.className = `chat-message${message.senderUid === player.id ? " chat-message--own" : ""}`;
    const content = document.createElement("p");
    content.textContent = message.text;
    const timestamp = document.createElement("time");
    const date = message.createdAt?.toDate?.();
    timestamp.textContent = date
      ? new Intl.DateTimeFormat("es-MX", { hour: "2-digit", minute: "2-digit" }).format(date)
      : "Enviando…";
    article.append(content, timestamp);
    return article;
  }

  function renderMessages(entries) {
    if (!entries.length) {
      const empty = document.createElement("p");
      empty.className = "social-empty";
      empty.textContent = "Aún no hay mensajes. ¡Saluda a tu amigo!";
      messages.replaceChildren(empty);
      return;
    }
    messages.replaceChildren(...entries.map(createMessage));
    messages.scrollTop = messages.scrollHeight;
  }

  async function openConversation(friend) {
    const version = ++loadingVersion;
    stopConversation();
    selectedFriend = friend;
    presenceState = { online: false, lastSeen: 0 };
    friendName.textContent = friend.name;
    updatePresenceLabel();
    typingLabel.textContent = "";
    input.disabled = false;
    sendButton.disabled = false;
    contactStatus.textContent = "";
    messages.replaceChildren(Object.assign(document.createElement("p"), {
      className: "social-empty",
      textContent: "Cargando mensajes…"
    }));

    try {
      const results = await Promise.allSettled([
        subscribeChatMessages(friend.uid, renderMessages, (error) => showError(error, "No se pudieron actualizar los mensajes.")),
        subscribeFriendPresence(friend.uid, (state) => {
          if (selectedFriend?.uid !== friend.uid) return;
          presenceState = state;
          updatePresenceLabel();
        }, (error) => showError(error, "No se pudo consultar la presencia.")),
        subscribeChatTyping(friend.uid, (isTyping) => {
          if (selectedFriend?.uid === friend.uid) {
            typingLabel.textContent = isTyping ? `${friend.name} está escribiendo…` : "";
          }
        }, (error) => showError(error, "No se pudo actualizar el chat."))
      ]);
      const failedSubscription = results.find((result) => result.status === "rejected");
      if (failedSubscription) {
        results.forEach((result) => {
          if (result.status === "fulfilled") result.value();
        });
        throw failedSubscription.reason;
      }
      const [messagesUnsubscribe, presenceUnsubscribe, typingUnsubscribe] =
        results.map((result) => result.value);
      if (disposed || version !== loadingVersion) {
        messagesUnsubscribe();
        presenceUnsubscribe();
        typingUnsubscribe();
        return;
      }
      conversationUnsubscriptions = [messagesUnsubscribe, presenceUnsubscribe, typingUnsubscribe];
      presenceTimer = window.setInterval(updatePresenceLabel, presenceRefreshMs);
    } catch (error) {
      if (version !== loadingVersion) return;
      showError(error, "No se pudo abrir esta conversación.");
      messages.replaceChildren();
      input.disabled = true;
      sendButton.disabled = true;
    }
  }

  function renderContacts(friends) {
    friendCount.textContent = String(friends.length);
    if (!friends.length) {
      const empty = document.createElement("p");
      empty.className = "social-empty";
      empty.textContent = "Agrega amigos para conversar.";
      contacts.replaceChildren(empty);
      return;
    }
    const buttons = friends.map((friend) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "chat-contact";
      button.dataset.friendUid = friend.uid;
      const avatar = document.createElement("span");
      avatar.className = "social-avatar";
      avatar.setAttribute("aria-hidden", "true");
      avatar.textContent = "❄";
      const identity = document.createElement("span");
      identity.className = "chat-contact-copy";
      const name = document.createElement("strong");
      name.textContent = friend.name;
      const uid = document.createElement("small");
      uid.textContent = `UID: ${friend.uid}`;
      identity.append(name, uid);
      button.append(avatar, identity);
      if (selectedFriend?.uid === friend.uid) button.classList.add("is-active");
      return button;
    });
    contacts.replaceChildren(...buttons);
  }

  async function loadContacts() {
    contactStatus.textContent = "Cargando amigos…";
    try {
      const relationships = await listAcceptedFriends();
      const friends = (await Promise.all(relationships.map(async (relationship) => {
        const profile = await loadPlayerProfile(relationship.uid);
        return profile ? { uid: relationship.uid, name: profile.name } : null;
      }))).filter(Boolean);
      renderContacts(friends);
      contactStatus.textContent = friends.length ? "" : "Tu lista de amigos está vacía.";
    } catch (error) {
      showError(error, "No se pudieron cargar tus amigos.");
    }
  }

  contacts.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-friend-uid]");
    if (!button) return;
    const friend = [...contacts.querySelectorAll("button[data-friend-uid]")]
      .find((entry) => entry.dataset.friendUid === button.dataset.friendUid);
    if (!friend) return;
    const current = selectedFriend?.uid === button.dataset.friendUid;
    if (current) return;
    const option = { uid: button.dataset.friendUid, name: button.querySelector("strong").textContent };
    renderContacts([...contacts.querySelectorAll("button[data-friend-uid]")].map((entry) => ({
      uid: entry.dataset.friendUid,
      name: entry.querySelector("strong").textContent
    })));
    void openConversation(option);
  });

  input.addEventListener("input", () => {
    if (!selectedFriend) return;
    if (!typing) {
      typing = true;
      void setChatTyping(selectedFriend.uid, true).catch((error) => {
        console.error("No se pudo actualizar el estado de escritura.", error);
      });
    }
    if (typingTimer !== null) window.clearTimeout(typingTimer);
    typingTimer = window.setTimeout(() => {
      typing = false;
      void setChatTyping(selectedFriend.uid, false).catch((error) => {
        console.error("No se pudo actualizar el estado de escritura.", error);
      });
    }, 1200);
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!selectedFriend || sendButton.disabled) return;
    sendButton.disabled = true;
    contactStatus.textContent = "";
    try {
      await sendChatMessage(selectedFriend.uid, input.value);
      input.value = "";
      typing = false;
      if (typingTimer !== null) window.clearTimeout(typingTimer);
      void setChatTyping(selectedFriend.uid, false).catch((error) => {
        console.error("No se pudo actualizar el estado de escritura.", error);
      });
    } catch (error) {
      showError(error, "No se pudo enviar el mensaje.");
    } finally {
      sendButton.disabled = false;
      input.focus();
    }
  });

  void loadContacts();
  window.addEventListener("pagehide", () => {
    disposed = true;
    loadingVersion += 1;
    stopConversation();
    stopPresence();
  }, { once: true });
}
