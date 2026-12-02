import { formatNumber } from "../core/utils.js";

export function renderLeaderboard(players, source, currentPlayerId = null, onReport = null) {
  const list = document.getElementById("leaderboard-list");
  const status = document.getElementById("leaderboard-status");
  list.replaceChildren();
  status.textContent = source === "global"
    ? "En vivo · clasificación global"
    : "Clasificación de este dispositivo";

  if (players.length === 0) {
    const empty = document.createElement("li");
    empty.className = "leaderboard-empty";
    empty.textContent = "Aún no hay jugadores en la tabla. ¡Sé el primero!";
    list.append(empty);
    return;
  }

  players.forEach((player, index) => {
    const row = document.createElement("li");
    const rank = document.createElement("span");
    const user = document.createElement("span");
    const profileLink = source === "global" && Boolean(player.id);
    const name = profileLink
      ? document.createElement("a")
      : document.createElement("span");
    const score = document.createElement("span");
    const star = document.createElement("img");
    row.className = "leaderboard-row";
    rank.className = "leaderboard-rank";
    rank.textContent = `${index + 1}.`;
    user.className = "leaderboard-user";
    name.className = "leaderboard-name";
    name.textContent = player.name;
    if (profileLink) {
      name.href = `profile.html?uid=${encodeURIComponent(player.id)}`;
      name.setAttribute("aria-label", `Inspeccionar perfil de ${player.name}`);
    }
    score.className = "leaderboard-stars";
    score.append(document.createTextNode(formatNumber(player.stars)));
    star.src = "assets/items/star.png";
    star.alt = "";
    score.append(star);
    user.append(name);
    row.append(rank, user, score);
    if (source === "global" && onReport && player.id !== currentPlayerId) {
      const reportButton = document.createElement("button");
      reportButton.className = "leaderboard-report";
      reportButton.type = "button";
      reportButton.setAttribute("aria-label", `Reportar a ${player.name}`);
      reportButton.title = "Reportar jugador";
      reportButton.textContent = "⚑";
      reportButton.addEventListener("click", () => onReport(player));
      row.append(reportButton);
    }
    list.append(row);
  });
}
