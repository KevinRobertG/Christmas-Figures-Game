import { getGameAssistantTip } from "../ai/game-assistant.js";
import { GAME } from "../core/config.js";
import { getCurrentPlayer, getLocalLeaderboard, savePlayer } from "../core/player.js";
import { applyPlayerCosmetic } from "../core/appearance.js";
import { getLeaderboard, getTopLeaderboard } from "../leaderboard/leaderboard.js";
import { updateHealthDisplay } from "../ui/effects.js";
import { createGameLoop } from "./game-loop.js";
import { setPaused } from "./pause.js";
import { bindKeyboardControls } from "./controls.js";
import { openGameMenu } from "../ui/menu.js";
import { createSnowfall } from "../ui/snow.js";
import { showHandAt } from "../ui/hand.js";
import { renderLeaderboard } from "../ui/leaderboard-view.js";
import { showToast } from "../ui/toast.js";
import { isSoundEnabled, playCollectTone, toggleSound } from "../ui/audio.js";
import { setSoundButton, updateHud } from "../ui/hud.js";
import { RARITIES } from "../data/rarity.js";
import { CHARACTERS } from "../data/characters.js";
import {
  collectGameItem,
  connectFirebase,
  deleteAccount,
  getCurrentAppRole,
  loadAccountPlayer,
  loadPlayerReports,
  loadRoleAuditLogs,
  loadSupportRequests,
  signOutAccount,
  submitPlayerReport,
  submitSupportRequest,
  subscribeRemoteLeaderboard,
  updatePlayerReport,
  updateSupportRequest
} from "../firebase/firebase.js";
import { getFirebaseErrorMessage } from "../firebase/firebase-diagnostics.js";

class GameController {
  constructor(player) {
    this.player = {
      health: GAME.maxHealth,
      round: 1,
      ...player
    };
    this.stage = document.getElementById("game-stage");
    this.fallingLayer = document.getElementById("falling-layer");
    this.modal = document.getElementById("game-modal");
    this.modalContent = document.getElementById("modal-content");
    this.loop = createGameLoop(
      this.fallingLayer,
      (kind, item) => this.collectItem(kind, item),
      () => this.player.round,
      (error) => this.reportFirebaseError(error)
    );
    this.paused = false;
    this.activeModal = null;
    this.modalTimer = null;
    this.unsubscribeLeaderboard = null;
    this.socialUnsubscribers = [];
    this.presenceCleanup = null;
    this.seenAlerts = {
      friends: new Set(),
      gifts: new Set(),
      pvp: new Set()
    };
    this.receivedInitialAlerts = new Set();
    this.pvpStatuses = new Map();
    this.realtimeDisposed = false;
    this.storageHandler = (event) => {
      if (event.key !== "cfg-players-v1") return;
      const current = getCurrentPlayer();
      if (!current || current.id !== this.player.id) return;
      this.player = current;
      updateHud(this.player);
      updateHealthDisplay(this.player.health, GAME.maxHealth);
      applyPlayerCosmetic(this.player);
      this.updateAssistant();
    };
    this.appRole = "player";
  }

  async initialize() {
    setSoundButton(isSoundEnabled());
    createSnowfall(document.getElementById("snow-layer"));
    this.bindEvents();
    window.addEventListener("pagehide", () => this.cleanupRealtimeListeners(), { once: true });

    try {
      const connection = await connectFirebase();
      if (!connection?.uid) {
        throw new Error("Debes iniciar sesión para jugar.");
      }
      this.appRole = await getCurrentAppRole();
      this.player = savePlayer(await loadAccountPlayer());
      applyPlayerCosmetic(this.player);
      updateHud(this.player);
      updateHealthDisplay(this.player.health, GAME.maxHealth);
      this.updateAssistant();
      void this.listenForSocialAlerts().catch((error) => {
        this.reportFirebaseError(error, "No se pudieron cargar las notificaciones sociales.");
      });
    } catch (error) {
      this.reportFirebaseError(error, "No se pudo cargar tu progreso desde Firestore.");
      return false;
    }

    try {
      this.unsubscribeLeaderboard = await subscribeRemoteLeaderboard((players) => {
        renderLeaderboard(
          getTopLeaderboard(players),
          "global",
          this.player.id,
          (player) => this.openReportDialog(player)
        );
      }, (error) => {
        console.error("Se perdió la actualización en tiempo real de la clasificación.", error);
        showToast("La clasificación no se pudo actualizar en tiempo real.", "warning");
      });
    } catch (error) {
      this.reportFirebaseError(error, "No se pudo conectar con la clasificación global.");
    }
    window.setTimeout(() => this.loop.start(), 500);
    return true;
  }

  async listenForSocialAlerts() {
    const {
      startPresence,
      subscribeIncomingFriendRequests,
      subscribeIncomingGifts,
      subscribePvpChallenges
    } = await import("../firebase/social-live.js");
    if (this.realtimeDisposed) return;
    this.presenceCleanup = startPresence();
    this.attachAlertListener(
      subscribeIncomingFriendRequests,
      (requests) => this.showSocialAlert("friends", requests, "solicitud(es) de amistad", "friends.html", "Ver solicitudes")
    );
    this.attachAlertListener(
      subscribeIncomingGifts,
      (gifts) => this.showSocialAlert("gifts", gifts, "regalo(s) pendiente(s)", "gift.html", "Ver regalos")
    );
    this.attachAlertListener(
      subscribePvpChallenges,
      (challenges) => {
        const incoming = challenges.filter((challenge) =>
          challenge.opponentUid === this.player.id && challenge.status === "pending"
        );
        this.showSocialAlert("pvp", incoming, "reto(s) PvP", "pvp.html", "Ver retos");
        const outgoingAccepted = challenges.filter((challenge) => {
          const wasPending = this.pvpStatuses.get(challenge.id) === "pending";
          return challenge.challengerUid === this.player.id
            && challenge.status === "accepted"
            && (wasPending || !this.receivedInitialAlerts.has("pvp-accepted"));
        });
        if (outgoingAccepted.length) {
          showToast("Tu amigo aceptó un reto PvP.", "info", 8000, {
            href: "pvp.html",
            label: "Abrir reto"
          });
        }
        challenges.forEach((challenge) => this.pvpStatuses.set(challenge.id, challenge.status));
        this.receivedInitialAlerts.add("pvp-accepted");
      }
    );
  }

  attachAlertListener(subscribe, onUpdate) {
    void subscribe(
      onUpdate,
      (error) => this.reportFirebaseError(error, "No se pudieron actualizar tus notificaciones sociales.")
    ).then((unsubscribe) => {
      if (this.realtimeDisposed) unsubscribe();
      else this.socialUnsubscribers.push(unsubscribe);
    }).catch((error) => {
      this.reportFirebaseError(error, "No se pudieron activar tus notificaciones sociales.");
    });
  }

  showSocialAlert(key, entries, description, href, actionLabel) {
    const activeIds = new Set(entries.map((entry) => entry.id));
    const previousIds = this.seenAlerts[key];
    const firstSnapshot = !this.receivedInitialAlerts.has(key);
    this.receivedInitialAlerts.add(key);
    const added = entries.filter((entry) => !previousIds.has(entry.id));
    this.seenAlerts[key] = activeIds;
    if (firstSnapshot && entries.length) {
      showToast(`Tienes ${entries.length} ${description}.`, "info", 8000, {
        href,
        label: actionLabel
      });
    } else if (added.length) {
      const newMessages = {
        friends: "Recibiste una nueva solicitud de amistad.",
        gifts: "Recibiste un nuevo regalo.",
        pvp: "Tienes un nuevo reto PvP."
      };
      showToast(newMessages[key], "info", 8000, {
        href,
        label: actionLabel
      });
    }
  }

  cleanupRealtimeListeners() {
    this.realtimeDisposed = true;
    window.removeEventListener("storage", this.storageHandler);
    if (this.unsubscribeLeaderboard) this.unsubscribeLeaderboard();
    this.socialUnsubscribers.forEach((unsubscribe) => unsubscribe());
    this.socialUnsubscribers = [];
    if (this.presenceCleanup) this.presenceCleanup();
  }

  reportFirebaseError(error, fallback = "No se pudo completar la operación en Firebase.") {
    console.error("Error en Firebase.", error);
    showToast(getFirebaseErrorMessage(error, fallback), "warning", 6000);
  }

  bindEvents() {
    window.addEventListener("storage", this.storageHandler);
    document.getElementById("pause-button").addEventListener("click", () => this.togglePause());
    document.getElementById("resume-button").addEventListener("click", () => this.togglePause(false));
    document.getElementById("menu-button").addEventListener("click", () => this.showMenu());
    document.getElementById("sound-button").addEventListener("click", () => this.changeSound());
    document.getElementById("refresh-leaderboard").addEventListener("click", () => this.refreshLeaderboard());
    document.getElementById("modal-close").addEventListener("click", () => this.closeModal());
    this.modal.addEventListener("click", (event) => {
      if (event.target === this.modal) this.closeModal();
    });
    this.stage.addEventListener("pointerdown", (event) => {
      if (event.target.closest(".pause-curtain")) return;
      showHandAt(this.stage, event.clientX, event.clientY);
      document.getElementById("stage-hint").classList.add("is-hidden");
    });

    bindKeyboardControls({
      togglePause: () => this.togglePause(),
      openMenu: () => this.showMenu(),
      toggleSound: () => this.changeSound()
    });
  }

  togglePause(force) {
    if (this.activeModal) return;
    const nextPaused = typeof force === "boolean" ? force : !this.paused;
    if (this.paused === nextPaused) return;
    this.paused = nextPaused;
    setPaused(this.paused, () => this.loop.pause(), () => this.loop.start());
  }

  showMenu() {
    if (this.activeModal) {
      if (this.activeModal === "menu") this.closeModal();
      return;
    }
    this.paused = true;
    setPaused(true, () => this.loop.pause(), () => this.loop.start());
    this.activeModal = "menu";
    openGameMenu({
      resume: () => this.closeModal(),
      showLeaderboard: () => {
        this.closeModal();
        document.querySelector(".score-card").scrollIntoView({ behavior: "smooth", block: "center" });
      },
      support: () => this.openSupportDialog(),
      canSupport: ["support", "admin"].includes(this.appRole),
      canModerate: ["moderator", "admin"].includes(this.appRole),
      canViewAudit: ["security", "admin"].includes(this.appRole),
      reviewSupport: () => void this.openStaffQueue("support"),
      reviewReports: () => void this.openStaffQueue("reports"),
      viewAudit: () => void this.openStaffQueue("audit"),
      signOut: () => void this.signOut(),
      deleteAccount: () => this.openDeleteAccountDialog()
    });
  }

  closeModal() {
    if (this.modalTimer !== null) {
      window.clearTimeout(this.modalTimer);
      this.modalTimer = null;
    }
    this.modal.hidden = true;
    this.activeModal = null;
    if (this.paused) {
      this.paused = false;
      setPaused(false, () => this.loop.pause(), () => this.loop.start());
    }
  }

  changeSound() {
    const enabled = toggleSound();
    setSoundButton(enabled);
    showToast(enabled ? "Sonidos activados." : "Sonidos silenciados.");
    if (enabled) playCollectTone();
  }

  updateAssistant(event = null) {
    const tip = getGameAssistantTip(this.player, event);
    document.getElementById("tip-title").textContent = tip.title;
    document.getElementById("tip-message").textContent = tip.message;
  }

  async signOut() {
    try {
      await signOutAccount();
      window.location.replace("index.html");
    } catch (error) {
      this.reportFirebaseError(error, "No se pudo cerrar la sesión.");
    }
  }

  openSupportDialog() {
    this.activeModal = "support-request";
    this.modalContent.innerHTML = `
      <p class="eyebrow">Estamos para ayudarte</p>
      <h2 id="modal-title">Contactar con soporte</h2>
      <p>No incluyas contraseñas ni datos bancarios en tu mensaje.</p>
      <form class="support-request-form" id="support-request-form">
        <label for="support-message">¿En qué podemos ayudarte?</label>
        <textarea id="support-message" name="message" minlength="5" maxlength="1500" required></textarea>
        <p class="form-error" id="support-error" role="alert" hidden></p>
        <p class="role-status" id="support-status" aria-live="polite"></p>
        <button class="button button--primary" id="support-submit" type="submit">Enviar solicitud</button>
      </form>`;
    this.modal.hidden = false;
    document.getElementById("support-request-form").addEventListener("submit", (event) => {
      event.preventDefault();
      void this.sendSupportRequest();
    });
  }

  async sendSupportRequest() {
    const message = document.getElementById("support-message").value;
    const submit = document.getElementById("support-submit");
    const errorElement = document.getElementById("support-error");
    const status = document.getElementById("support-status");
    submit.disabled = true;
    errorElement.hidden = true;
    status.textContent = "";
    try {
      await submitSupportRequest(message);
      status.textContent = "Solicitud enviada de forma segura.";
      document.getElementById("support-message").value = "";
    } catch (error) {
      console.error("No se pudo enviar la solicitud de soporte.", error);
      errorElement.textContent = getFirebaseErrorMessage(error, error.message || "No se pudo enviar la solicitud.");
      errorElement.hidden = false;
    } finally {
      submit.disabled = false;
    }
  }

  openReportDialog(player) {
    if (!this.paused) {
      this.paused = true;
      setPaused(true, () => this.loop.pause(), () => this.loop.start());
    }
    this.reportTarget = player.id;
    this.activeModal = "player-report";
    this.modalContent.innerHTML = `
      <p class="eyebrow">Seguridad de la comunidad</p>
      <h2 id="modal-title">Reportar jugador</h2>
      <p>Reporta solo conductas que incumplan las reglas. El equipo de moderación verá el motivo, no tu contraseña.</p>
      <p class="report-target">Cuenta: <strong id="report-target"></strong></p>
      <form class="support-request-form" id="player-report-form">
        <label for="report-reason">Describe el problema</label>
        <textarea id="report-reason" name="reason" minlength="5" maxlength="1000" required></textarea>
        <p class="form-error" id="report-error" role="alert" hidden></p>
        <p class="role-status" id="report-status" aria-live="polite"></p>
        <button class="button button--primary" id="report-submit" type="submit">Enviar reporte</button>
      </form>`;
    document.getElementById("report-target").textContent = player.name;
    this.modal.hidden = false;
    document.getElementById("player-report-form").addEventListener("submit", (event) => {
      event.preventDefault();
      void this.sendPlayerReport();
    });
  }

  async sendPlayerReport() {
    const reason = document.getElementById("report-reason").value;
    const submit = document.getElementById("report-submit");
    const errorElement = document.getElementById("report-error");
    const status = document.getElementById("report-status");
    submit.disabled = true;
    errorElement.hidden = true;
    try {
      await submitPlayerReport(this.reportTarget, reason);
      status.textContent = "Reporte enviado al equipo de moderación.";
      document.getElementById("report-reason").value = "";
    } catch (error) {
      console.error("No se pudo enviar el reporte.", error);
      errorElement.textContent = getFirebaseErrorMessage(error, error.message || "No se pudo enviar el reporte.");
      errorElement.hidden = false;
    } finally {
      submit.disabled = false;
    }
  }

  async openStaffQueue(kind) {
    const views = {
      support: { title: "Bandeja de soporte", load: loadSupportRequests },
      reports: { title: "Reportes de jugadores", load: loadPlayerReports },
      audit: { title: "Auditoría de roles", load: loadRoleAuditLogs }
    };
    const view = views[kind];
    const modalName = `staff-${kind}`;
    this.activeModal = modalName;
    this.modalContent.innerHTML = `
      <p class="eyebrow">Herramientas de seguridad</p>
      <h2 id="modal-title">${view.title}</h2>
      <p id="staff-message" class="role-status" aria-live="polite">Cargando registros…</p>
      <div class="staff-record-list" id="staff-record-list"></div>`;
    this.modal.hidden = false;
    try {
      const records = await view.load();
      if (this.activeModal !== modalName) return;
      this.renderStaffRecords(kind, records);
    } catch (error) {
      console.error(`No se pudo cargar ${view.title.toLowerCase()}.`, error);
      if (this.activeModal !== modalName) return;
      const message = document.getElementById("staff-message");
      message.textContent = getFirebaseErrorMessage(error, "No se pudo cargar la bandeja.");
    }
  }

  renderStaffRecords(kind, records) {
    const list = document.getElementById("staff-record-list");
    const message = document.getElementById("staff-message");
    list.replaceChildren();
    message.textContent = records.length ? `${records.length} registros recientes` : "No hay registros disponibles.";

    records.forEach((record) => {
      const article = document.createElement("article");
      const heading = document.createElement("h3");
      article.className = "staff-record";
      heading.textContent = kind === "support"
        ? `Solicitud · ${record.status}`
        : kind === "reports"
          ? `Reporte · ${record.status}`
          : `Rol · ${record.previousRole} → ${record.newRole}`;
      article.append(heading);

      const details = document.createElement("p");
      if (kind === "support") {
        details.textContent = `Cuenta: ${record.ownerId} · ${record.message}`;
      } else if (kind === "reports") {
        details.textContent = `Reportante: ${record.reporterUid} · Cuenta reportada: ${record.targetUid} · ${record.reason}`;
      } else {
        details.textContent = `Por: ${record.actorUid} · Para: ${record.targetUid}`;
      }
      article.append(details);

      if (kind !== "audit") {
        const editor = document.createElement("textarea");
        const statusInput = document.createElement("select");
        const saveButton = document.createElement("button");
        const feedback = document.createElement("p");
        editor.setAttribute("aria-label", kind === "support" ? "Respuesta al usuario" : "Resolución del reporte");
        editor.maxLength = kind === "support" ? 2000 : 1000;
        editor.value = kind === "support" ? record.response || "" : record.resolution || "";
        editor.placeholder = kind === "support" ? "Respuesta (opcional)" : "Resolución (opcional)";
        const statuses = kind === "support"
          ? ["open", "in-progress", "resolved"]
          : ["open", "reviewing", "resolved", "dismissed"];
        statuses.forEach((value) => {
          const option = document.createElement("option");
          option.value = value;
          option.textContent = value;
          statusInput.append(option);
        });
        statusInput.value = record.status;
        statusInput.setAttribute("aria-label", "Estado");
        saveButton.className = "button button--secondary";
        saveButton.type = "button";
        saveButton.textContent = kind === "support" ? "Responder y guardar" : "Actualizar reporte";
        feedback.className = "role-status";
        feedback.setAttribute("aria-live", "polite");
        saveButton.addEventListener("click", async () => {
          saveButton.disabled = true;
          feedback.textContent = "";
          try {
            if (kind === "support") {
              await updateSupportRequest(record.id, statusInput.value, editor.value);
            } else {
              await updatePlayerReport(record.id, statusInput.value, editor.value);
            }
            record.status = statusInput.value;
            heading.textContent = kind === "support"
              ? `Solicitud · ${record.status}`
              : `Reporte · ${record.status}`;
            feedback.textContent = "Cambios guardados.";
          } catch (error) {
            console.error("No se pudieron guardar los cambios del registro.", error);
            feedback.textContent = getFirebaseErrorMessage(error, error.message || "No se pudieron guardar los cambios.");
          } finally {
            saveButton.disabled = false;
          }
        });
        article.append(statusInput, editor, saveButton, feedback);
      }
      list.append(article);
    });
  }

  openDeleteAccountDialog() {
    this.activeModal = "account-delete";
    this.modalContent.innerHTML = `
      <p class="eyebrow">Acción permanente</p>
      <h2 id="modal-title">Eliminar cuenta</h2>
      <p>Se eliminarán tu cuenta de Firebase, tu progreso y tus figuras. Esta acción no se puede deshacer.</p>
      <form class="account-delete-form" id="account-delete-form">
        <label for="delete-password">Confirma tu contraseña</label>
        <input id="delete-password" name="password" type="password" autocomplete="current-password" required>
        <label class="delete-confirm-label"><input id="delete-confirm" type="checkbox" required> Entiendo que se eliminará permanentemente mi cuenta.</label>
        <p class="form-error" id="delete-error" role="alert" hidden></p>
        <button class="button button--danger" id="delete-submit" type="submit">Eliminar cuenta y progreso</button>
      </form>`;
    this.modal.hidden = false;
    document.getElementById("account-delete-form").addEventListener("submit", (event) => {
      event.preventDefault();
      void this.confirmAccountDeletion();
    });
  }

  async confirmAccountDeletion() {
    const passwordInput = document.getElementById("delete-password");
    const submit = document.getElementById("delete-submit");
    const errorElement = document.getElementById("delete-error");
    submit.disabled = true;
    errorElement.hidden = true;
    try {
      await deleteAccount(passwordInput.value);
      window.location.replace("index.html");
    } catch (error) {
      console.error("No se pudo eliminar la cuenta de Firebase.", error);
      errorElement.textContent = getFirebaseErrorMessage(error, "No se pudo eliminar la cuenta. Inténtalo de nuevo.");
      errorElement.hidden = false;
      submit.disabled = false;
    }
  }

  async collectItem(kind, item) {
    try {
      const result = await collectGameItem(kind);
      this.player = result.player;
      updateHealthDisplay(this.player.health, GAME.maxHealth);
      this.updateProgress();
      this.updateAssistant(result.damageBlocked ? "shield" : result.kind);

      if (result.kind === "diamond") {
        showToast("¡Estrella de diamante! +300 monedas.");
        playCollectTone();
        return;
      }

      const character = CHARACTERS.find((entry) => entry.id === result.characterId);
      if (!character) throw new Error(`Firebase devolvió una figura desconocida: ${result.characterId}`);
      if (result.roundEnded) this.fallingLayer.replaceChildren();
      this.showCharacter(
        character,
        result.reward,
        result.damage,
        result.roundEnded,
        result.damageBlocked
      );
      playCollectTone();
    } catch (error) {
      this.reportFirebaseError(error, "No se pudo guardar el progreso en Firestore.");
    }
  }

  showCharacter(character, reward, damage, roundEnded, damageBlocked = false) {
    const rarity = RARITIES[character.rarity];
    this.paused = true;
    this.loop.pause();
    this.activeModal = "reveal";
    this.modalContent.innerHTML = `
      <div class="modal-figure-wrap"><span class="figure-ground-glow" aria-hidden="true"></span><img class="modal-figure" src="${character.image}" alt="${character.name}"></div>
      <span class="rarity-pill rarity-pill--${rarity.className}">${rarity.label}</span>
      <h2 id="modal-title">${character.name}</h2>
      <p>${damageBlocked ? "Tu escudo de nieve bloqueó este golpe." : character.description}</p>
      <p class="reward-note"><img src="assets/items/star.png" alt="">+${reward.stars} estrellas <span>·</span> +${reward.money} monedas</p>
      ${damageBlocked ? '<p class="shield-blocked">¡Escudo consumido! No perdiste vida.</p>' : ""}
      ${damage ? `<p class="figure-warning">−${damage} puntos de vida</p>` : ""}
      ${roundEnded ? '<p class="round-reset-note"><strong>¡Perdiste la ronda!</strong><br>Empieza una partida nueva. Conservas tus estrellas, monedas y figuras.</p>' : ""}`;
    this.modal.hidden = false;
    this.modalTimer = window.setTimeout(() => {
      this.modalTimer = null;
      this.closeModal();
    }, GAME.revealDuration);
  }

  updateProgress() {
    this.player = savePlayer(this.player);
    updateHud(this.player);
  }

  async refreshLeaderboard() {
    const button = document.getElementById("refresh-leaderboard");
    button.disabled = true;
    try {
      const result = await getLeaderboard();
      renderLeaderboard(
        result.players,
        result.source,
        this.player.id,
        (player) => this.openReportDialog(player)
      );
    } catch (error) {
      console.error("No se pudo cargar la clasificación.", error);
      renderLeaderboard(getLocalLeaderboard(), "local");
      showToast("No se pudo actualizar la clasificación global.", "warning");
    } finally {
      button.disabled = false;
    }
  }
}

export async function startGame() {
  const player = getCurrentPlayer();
  if (!player) {
    window.location.replace("username.html");
    return;
  }
  const controller = new GameController(player);
  await controller.initialize();
}
