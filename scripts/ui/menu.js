export function openGameMenu(handlers) {
  const backdrop = document.getElementById("game-modal");
  const content = document.getElementById("modal-content");
  content.innerHTML = `
    <p class="eyebrow">Un momento de calma</p>
    <h2 id="modal-title">Menú del juego</h2>
    <p class="menu-profile">Tu progreso se guarda mientras juegas.</p>
    <div class="modal-menu-actions">
      <button class="button button--primary" id="menu-resume" type="button">Volver a jugar</button>
      <button class="button button--secondary" id="menu-leaderboard" type="button">Ver clasificación</button>
      <button class="button button--secondary" id="menu-support" type="button">Contactar con soporte</button>
      ${handlers.canSupport ? '<button class="button button--secondary" id="menu-support-queue" type="button">Bandeja de soporte</button>' : ""}
      ${handlers.canModerate ? '<button class="button button--secondary" id="menu-reports" type="button">Revisar reportes</button>' : ""}
      ${handlers.canViewAudit ? '<button class="button button--secondary" id="menu-audit" type="button">Auditoría de roles</button>' : ""}
      <a class="button button--secondary" href="inventory.html">Mi colección</a>
      <a class="button button--secondary" href="shop.html">Tienda navideña</a>
      <a class="button button--secondary" href="profile.html">Mi perfil</a>
      <a class="button button--secondary" href="agg.html">Buscar jugadores y amigos</a>
      <a class="button button--secondary" href="gift.html">Enviar regalos</a>
      <a class="button button--secondary" href="chat.html">Chat de amigos</a>
      <a class="button button--secondary" href="pvp.html">Retos PvP</a>
      <a class="button button--secondary" href="username.html">Cambiar nombre</a>
      <button class="button button--secondary" id="menu-sign-out" type="button">Cerrar sesión</button>
      <button class="button button--danger" id="menu-delete-account" type="button">Eliminar cuenta</button>
    </div>`;
  backdrop.hidden = false;
  document.getElementById("menu-resume").addEventListener("click", handlers.resume);
  document.getElementById("menu-leaderboard").addEventListener("click", handlers.showLeaderboard);
  document.getElementById("menu-support").addEventListener("click", handlers.support);
  document.getElementById("menu-sign-out").addEventListener("click", handlers.signOut);
  document.getElementById("menu-delete-account").addEventListener("click", handlers.deleteAccount);
  if (handlers.canSupport) {
    document.getElementById("menu-support-queue").addEventListener("click", handlers.reviewSupport);
  }
  if (handlers.canModerate) {
    document.getElementById("menu-reports").addEventListener("click", handlers.reviewReports);
  }
  if (handlers.canViewAudit) {
    document.getElementById("menu-audit").addEventListener("click", handlers.viewAudit);
  }
}
