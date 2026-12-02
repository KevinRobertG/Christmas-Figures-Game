import { formatNumber } from "../core/utils.js";

function createSocialAvatar() {
  const avatar = document.createElement("span");
  avatar.className = "social-avatar";
  avatar.setAttribute("aria-hidden", "true");
  avatar.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9M8.5 4.5 12 7l3.5-2.5M8.5 19.5 12 17l3.5 2.5M3.5 11l3.7 1-1 3.7M20.5 13l-3.7-1 1-3.7"/></svg>';
  return avatar;
}

function createStat(label, value) {
  const stat = document.createElement("span");
  stat.className = "social-stat";
  const caption = document.createElement("small");
  caption.textContent = label;
  const content = document.createElement("strong");
  content.textContent = value;
  stat.append(caption, content);
  return stat;
}

export function createPlayerSummary(player) {
  const card = document.createElement("article");
  card.className = "social-player-card";

  const heading = document.createElement("div");
  heading.className = "social-player-heading";
  heading.append(createSocialAvatar());

  const identity = document.createElement("div");
  identity.className = "social-player-identity";
  const name = document.createElement("a");
  name.className = "social-player-name";
  name.href = `profile.html?uid=${encodeURIComponent(player.id)}`;
  name.textContent = player.name;
  const uid = document.createElement("code");
  uid.className = "social-player-uid";
  uid.textContent = `UID: ${player.id}`;
  identity.append(name, uid);
  heading.append(identity);

  const description = document.createElement("p");
  description.className = "social-player-description";
  description.textContent = player.description || "Este jugador aún no ha escrito una descripción.";

  const stats = document.createElement("div");
  stats.className = "social-player-stats";
  stats.append(
    createStat("Estrellas", formatNumber(player.stars)),
    createStat("Ronda", formatNumber(player.round)),
    createStat("Figuras", formatNumber(player.collectionCount))
  );

  const actions = document.createElement("div");
  actions.className = "social-card-actions";
  card.append(heading, description, stats, actions);
  return { card, actions };
}

export function createSocialButton(label, action, className = "button button--secondary") {
  const button = document.createElement("button");
  button.type = "button";
  button.className = className;
  button.dataset.socialAction = action;
  button.textContent = label;
  return button;
}

export function getOtherFriendUid(friendship, uid) {
  return friendship.senderUid === uid ? friendship.recipientUid : friendship.senderUid;
}

export function createSocialEmpty(message) {
  const empty = document.createElement("p");
  empty.className = "social-empty";
  empty.textContent = message;
  return empty;
}
