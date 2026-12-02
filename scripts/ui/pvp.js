import { getCurrentPlayer, savePlayer } from "../core/player.js";
import { applyPlayerCosmetic } from "../core/appearance.js";
import { CHARACTERS } from "../data/characters.js";
import { formatNumber } from "../core/utils.js";
import {
  acceptPvpChallenge,
  closePvpChallenge,
  createPvpChallenge,
  listAcceptedFriends,
  lockPvpStake,
  markPvpChallengeCompleted,
  refundPvpStake,
  settlePvpChallenge,
  startPresence,
  submitPvpScore,
  subscribePvpChallenges,
  subscribePvpMatch
} from "../firebase/social-live.js";
import { loadPlayerProfile } from "../firebase/firebase.js";
import { getFirebaseErrorMessage } from "../firebase/firebase-diagnostics.js";

const MATCH_DURATION = 60000;
const START_DELAY = 5000;
const ITEM_FALL_MS = 2800;
const ITEM_REWARD = 1;
const characterNames = new Map(CHARACTERS.map((character) => [character.id, character.name]));

export function setupPvpPage() {
  const initialPlayer = getCurrentPlayer();
  if (!initialPlayer) {
    window.location.replace("username.html");
    return;
  }
  applyPlayerCosmetic(initialPlayer);

  const lobby = document.getElementById("pvp-lobby");
  const matchPanel = document.getElementById("pvp-match");
  const friendSelect = document.getElementById("pvp-friend");
  const challengeForm = document.getElementById("pvp-challenge-form");
  const challengeList = document.getElementById("pvp-challenges");
  const formStatus = document.getElementById("pvp-form-status");
  const challengeFeedStatus = document.getElementById("pvp-feed-status");
  const stakeKind = document.getElementById("pvp-stake-kind");
  const stakeAmount = document.getElementById("pvp-stake-value");
  const stakeItem = document.getElementById("pvp-stake-item");
  const acceptPanel = document.getElementById("pvp-accept-panel");
  const acceptKind = document.getElementById("pvp-accept-kind");
  const acceptAmount = document.getElementById("pvp-accept-value");
  const acceptItem = document.getElementById("pvp-accept-item");
  const acceptStatus = document.getElementById("pvp-accept-status");
  const lockButton = document.getElementById("pvp-lock-stake");
  const cancelMatchButton = document.getElementById("pvp-cancel-match");
  const matchStatus = document.getElementById("pvp-match-status");
  const resultLabel = document.getElementById("pvp-result");
  const arena = document.getElementById("pvp-arena");
  const ownScoreLabel = document.getElementById("pvp-own-score");
  const opponentScoreLabel = document.getElementById("pvp-opponent-score");
  const timeLabel = document.getElementById("pvp-time-left");
  const stopPresence = startPresence();
  let player = initialPlayer;
  let friends = [];
  let challenges = [];
  let pendingAcceptId = null;
  let unsubscribeChallenges = null;
  let unsubscribeMatch = null;
  let matchId = null;
  let matchState = null;
  let localScore = 0;
  let activeStartAt = null;
  let ticker = null;
  let spawnTimer = null;
  let syncTimer = null;
  let settlementBusy = false;
  let settled = false;
  let refunding = false;
  let sentScore = -1;
  let arenaStarted = false;
  let disposed = false;

  function setStatus(element, error, fallback) {
    console.error(fallback, error);
    element.textContent = getFirebaseErrorMessage(error, error.message || fallback);
  }

  function populateCharacterSelect(select) {
    select.replaceChildren();
    (player.inventory || []).forEach((id) => {
      const option = document.createElement("option");
      option.value = id;
      option.textContent = characterNames.get(id) || id;
      select.append(option);
    });
  }

  function configureStakeFields(kindSelect, amountInput, itemSelect, amountLabel, itemLabel) {
    const isItem = kindSelect.value === "character";
    amountInput.hidden = isItem;
    amountInput.required = !isItem;
    amountLabel.hidden = isItem;
    itemSelect.hidden = !isItem;
    itemSelect.required = isItem;
    itemLabel.hidden = !isItem;
    amountLabel.textContent = kindSelect.value === "stars"
      ? "Cantidad de estrellas"
      : "Cantidad de monedas";
    populateCharacterSelect(itemSelect);
  }

  function readStake(kindSelect, amountInput, itemSelect) {
    if (kindSelect.value === "character") {
      return { kind: "character", itemId: itemSelect.value };
    }
    return { kind: kindSelect.value, amount: amountInput.value };
  }

  function describeStake(stake) {
    if (!stake) return "Sin apuesta";
    if (stake.kind === "character") return characterNames.get(stake.itemId) || "Figura";
    return `${formatNumber(stake.amount)} ${stake.kind === "stars" ? "estrellas" : "monedas"}`;
  }

  async function loadFriends() {
    const relationships = await listAcceptedFriends();
    friends = (await Promise.all(relationships.map(async ({ uid }) => {
      const profile = await loadPlayerProfile(uid);
      return profile ? { uid, name: profile.name } : null;
    }))).filter(Boolean);
    friendSelect.replaceChildren(new Option("Selecciona un amigo", ""));
    friends.forEach((friend) => {
      const option = document.createElement("option");
      option.value = friend.uid;
      option.textContent = friend.name;
      friendSelect.append(option);
    });
    if (!friends.length) friendSelect.options[0].textContent = "Agrega amigos antes de retar";
    document.getElementById("pvp-challenge-submit").disabled = !friends.length;
  }

  function createAction(label, action, id, className = "button button--secondary") {
    const button = document.createElement("button");
    button.type = "button";
    button.className = className;
    button.dataset.pvpAction = action;
    button.dataset.challengeId = id;
    button.textContent = label;
    return button;
  }

  function renderChallenge(challenge) {
    const card = document.createElement("article");
    card.className = "social-feed-card";
    const copy = document.createElement("div");
    copy.className = "social-feed-copy";
    const incoming = challenge.opponentUid === player.id;
    const otherUid = incoming ? challenge.challengerUid : challenge.opponentUid;
    const heading = document.createElement("h3");
    heading.textContent = incoming ? `Reto recibido · ${otherUid}` : `Reto para · ${otherUid}`;
    const detail = document.createElement("p");
    detail.textContent = challenge.status === "pending"
      ? `${incoming ? "Te invitan a jugar" : "Esperando respuesta"} · apuesta: ${describeStake(challenge.challengerStake)}`
      : challenge.status === "accepted"
        ? `Aceptado · tu apuesta: ${describeStake(incoming ? challenge.opponentStake : challenge.challengerStake)}`
        : `Reto ${challenge.status}`;
    copy.append(heading, detail);
    card.append(copy);
    const actions = document.createElement("div");
    actions.className = "social-card-actions";
    if (challenge.status === "pending" && incoming) {
      actions.append(
        createAction("Aceptar y elegir apuesta", "accept", challenge.id, "button button--primary"),
        createAction("Rechazar", "decline", challenge.id)
      );
    } else if (challenge.status === "pending") {
      actions.append(createAction("Cancelar reto", "cancel", challenge.id));
    } else if (challenge.status === "accepted") {
      actions.append(createAction("Abrir partida", "open", challenge.id, "button button--primary"));
    } else if (["cancelled", "declined"].includes(challenge.status)) {
      actions.append(createAction("Recuperar mi apuesta", "refund", challenge.id));
    }
    if (actions.children.length) card.append(actions);
    return card;
  }

  function renderChallenges() {
    const visible = [...challenges].sort((left, right) => {
      const leftTime = left.createdAt?.toMillis?.() || 0;
      const rightTime = right.createdAt?.toMillis?.() || 0;
      return rightTime - leftTime;
    });
    if (!visible.length) {
      const empty = document.createElement("p");
      empty.className = "social-empty";
      empty.textContent = "Todavía no tienes retos. Invita a un amigo para empezar.";
      challengeList.replaceChildren(empty);
      return;
    }
    challengeList.replaceChildren(...visible.map(renderChallenge));
  }

  function applyPlayerUpdate(updatedPlayer) {
    if (updatedPlayer) player = savePlayer(updatedPlayer);
  }

  async function handleLobbyAction(event) {
    const button = event.target.closest("button[data-pvp-action]");
    if (!button || button.disabled) return;
    const action = button.dataset.pvpAction;
    const id = button.dataset.challengeId;
    button.disabled = true;
    try {
      if (action === "accept") {
        pendingAcceptId = id;
        acceptStatus.textContent = "";
        configureStakeFields(
          acceptKind,
          acceptAmount,
          acceptItem,
          document.getElementById("pvp-accept-value-label"),
          document.getElementById("pvp-accept-item-label")
        );
        acceptPanel.hidden = false;
        acceptPanel.scrollIntoView({ behavior: "smooth", block: "center" });
      } else if (action === "decline" || action === "cancel") {
        await closePvpChallenge(id, action === "decline" ? "declined" : "cancelled");
      } else if (action === "open") {
        window.location.href = `pvp.html?match=${encodeURIComponent(id)}`;
      } else if (action === "refund") {
        applyPlayerUpdate(await refundPvpStake(id));
        formStatus.textContent = "Tu apuesta fue devuelta.";
      }
    } catch (error) {
      setStatus(formStatus, error, "No se pudo gestionar el reto.");
      button.disabled = false;
    }
  }

  function findScore(state, uid) {
    return state.scores.find((score) => score.uid === uid) || null;
  }

  function findEscrow(state, uid) {
    return state.escrows.find((escrow) => escrow.uid === uid) || null;
  }

  function stopArena() {
    if (ticker !== null) window.clearInterval(ticker);
    if (spawnTimer !== null) window.clearInterval(spawnTimer);
    if (syncTimer !== null) window.clearInterval(syncTimer);
    ticker = null;
    spawnTimer = null;
    syncTimer = null;
    arenaStarted = false;
    arena.replaceChildren();
  }

  function addFallingGift() {
    const gift = document.createElement("button");
    gift.type = "button";
    gift.className = "pvp-falling-gift";
    gift.textContent = "🎁";
    gift.setAttribute("aria-label", "Atrapar regalo");
    gift.style.left = `${8 + Math.floor(Math.random() * 84)}%`;
    gift.addEventListener("click", () => {
      if (!arenaStarted) return;
      localScore += ITEM_REWARD;
      ownScoreLabel.textContent = String(localScore);
      gift.remove();
    }, { once: true });
    arena.append(gift);
    window.setTimeout(() => gift.remove(), ITEM_FALL_MS);
  }

  async function saveScore(finished) {
    if (!matchId) return;
    try {
      await submitPvpScore(matchId, localScore, finished);
      sentScore = localScore;
    } catch (error) {
      console.error("No se pudo sincronizar el resultado PvP.", error);
      matchStatus.textContent = getFirebaseErrorMessage(error, "No se pudo sincronizar tu puntuación.");
    }
  }

  function finishArena() {
    if (!arenaStarted) return;
    stopArena();
    timeLabel.textContent = "0";
    matchStatus.textContent = "Terminaste. Esperando a tu amigo…";
    void saveScore(true);
  }

  function startArena(startAt, ownScore) {
    if (ownScore?.finished) {
      localScore = ownScore.score;
      ownScoreLabel.textContent = String(localScore);
      matchStatus.textContent = "Tu partida terminó. Esperando el resultado de tu amigo…";
      return;
    }
    if (arenaStarted && activeStartAt === startAt) return;
    stopArena();
    activeStartAt = startAt;
    localScore = ownScore?.score || 0;
    ownScoreLabel.textContent = String(localScore);
    const startCountdown = () => {
      const remaining = startAt - Date.now();
      if (remaining > 0) {
        timeLabel.textContent = String(Math.ceil((remaining + MATCH_DURATION) / 1000));
        matchStatus.textContent = `¡Prepárate! La partida empieza en ${Math.ceil(remaining / 1000)} s.`;
        return;
      }
      if (ticker !== null) window.clearInterval(ticker);
      arenaStarted = true;
      matchStatus.textContent = "¡Atrapa los regalos!";
      spawnTimer = window.setInterval(addFallingGift, 760);
      ticker = window.setInterval(() => {
        const remainingMs = startAt + MATCH_DURATION - Date.now();
        timeLabel.textContent = String(Math.max(0, Math.ceil(remainingMs / 1000)));
        if (remainingMs <= 0) finishArena();
      }, 250);
      syncTimer = window.setInterval(() => {
        if (localScore !== sentScore) void saveScore(false);
      }, 5000);
    };
    startCountdown();
    if (Date.now() < startAt) {
      ticker = window.setInterval(startCountdown, 250);
    }
  }

  async function settleIfReady(state) {
    if (state.scores.length < 2 || state.scores.some((score) => !score.finished) || settlementBusy || settled) return;
    settlementBusy = true;
    matchStatus.textContent = "Ambos terminaron. Repartiendo la apuesta…";
    try {
      const settlement = await settlePvpChallenge(matchId);
      applyPlayerUpdate(settlement?.player);
      const firstScore = state.scores.find((score) => score.uid === state.challenge.members[0])?.score || 0;
      const secondScore = state.scores.find((score) => score.uid === state.challenge.members[1])?.score || 0;
      const ownScore = findScore(state, player.id)?.score || 0;
      const opponentUid = state.challenge.members.find((uid) => uid !== player.id);
      const opponentScore = findScore(state, opponentUid)?.score || 0;
      resultLabel.textContent = firstScore === secondScore
        ? "¡Empate! Cada quien recuperó su apuesta."
        : (ownScore > opponentScore ? "¡Ganaste el duelo y recibiste el pozo!" : "Esta vez ganó tu amigo.");
      await markPvpChallengeCompleted(matchId);
      matchStatus.textContent = "Partida finalizada.";
      settled = true;
      stopArena();
    } catch (error) {
      console.error("No se pudo repartir la apuesta PvP.", error);
      matchStatus.textContent = getFirebaseErrorMessage(error, "No se pudo repartir la apuesta. Se reintentará.");
      window.setTimeout(() => {
        settlementBusy = false;
        if (matchState) void settleIfReady(matchState);
      }, 5000);
      return;
    }
    settlementBusy = false;
  }

  async function updateMatch(state) {
    matchState = state;
    const { challenge, escrows, scores } = state;
    const opponentUid = challenge.members.find((uid) => uid !== player.id);
    const opponentScore = findScore(state, opponentUid);
    const ownScore = findScore(state, player.id);
    const ownEscrow = findEscrow(state, player.id);
    const opponentEscrow = findEscrow(state, opponentUid);
    ownScoreLabel.textContent = String(ownScore?.score ?? localScore);
    opponentScoreLabel.textContent = opponentScore ? String(opponentScore.score) : "—";
    document.getElementById("pvp-match-title").textContent = "Duelo de regalos";

    if (challenge.status === "cancelled" || challenge.status === "declined") {
      stopArena();
      matchStatus.textContent = "El reto se canceló.";
      if (ownEscrow && !refunding) {
        refunding = true;
        try {
          applyPlayerUpdate(await refundPvpStake(matchId));
          resultLabel.textContent = "Tu apuesta fue devuelta.";
        } catch (error) {
          setStatus(resultLabel, error, "No se pudo devolver la apuesta.");
        } finally {
          refunding = false;
        }
      }
      return;
    }
    if (challenge.status === "completed") {
      stopArena();
      matchStatus.textContent = "Partida finalizada.";
      if (state.scores.length === 2) {
        const [first, second] = challenge.members.map((uid) => findScore(state, uid)?.score || 0);
        resultLabel.textContent = first === second
          ? "¡Empate! Cada quien recuperó su apuesta."
          : (findScore(state, player.id)?.score > findScore(state, opponentUid)?.score
            ? "¡Ganaste el duelo y recibiste el pozo!"
            : "Esta vez ganó tu amigo.");
      }
      return;
    }
    if (challenge.status !== "accepted") {
      matchStatus.textContent = "Esperando que tu amigo acepte el reto.";
      return;
    }

    lockButton.hidden = Boolean(ownEscrow);
    cancelMatchButton.hidden = false;
    if (escrows.length < 2) {
      matchStatus.textContent = ownEscrow
        ? "Apuesta bloqueada. Esperando a que tu amigo bloquee la suya…"
        : "Bloquea tu apuesta para que empiece el duelo.";
      return;
    }
    cancelMatchButton.hidden = Date.now() <= Math.max(
      ...escrows.map((entry) => entry.createdAt?.toMillis?.() || 0)
    ) + 105000;
    const startAt = Math.max(...escrows.map((entry) => entry.createdAt?.toMillis?.() || 0)) + START_DELAY;
    if (ownScore?.finished) {
      stopArena();
      localScore = ownScore.score;
      matchStatus.textContent = "Tu partida terminó. Esperando a tu amigo…";
    } else {
      startArena(startAt, ownScore);
    }
    await settleIfReady(state);
  }

  async function openMatch(id) {
    lobby.hidden = true;
    matchPanel.hidden = false;
    matchId = id;
    matchStatus.textContent = "Conectando con el reto…";
    try {
      const unsubscribe = await subscribePvpMatch(id, (state) => void updateMatch(state), (error) => {
        setStatus(matchStatus, error, "Se perdió la conexión con la partida.");
      });
      if (disposed) unsubscribe();
      else unsubscribeMatch = unsubscribe;
    } catch (error) {
      setStatus(matchStatus, error, "No se pudo abrir la partida.");
      matchPanel.querySelector(".pvp-arena").hidden = true;
      lockButton.hidden = true;
      cancelMatchButton.hidden = true;
    }
  }

  challengeForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const submit = document.getElementById("pvp-challenge-submit");
    submit.disabled = true;
    formStatus.textContent = "";
    try {
      const challenge = await createPvpChallenge(
        friendSelect.value,
        readStake(stakeKind, stakeAmount, stakeItem)
      );
      formStatus.textContent = "Reto enviado. Tu amigo recibirá una notificación en tiempo real.";
      challengeForm.reset();
      stakeKind.value = "money";
      configureStakeFields(stakeKind, stakeAmount, stakeItem,
        document.getElementById("pvp-stake-value-label"),
        document.getElementById("pvp-stake-item-label"));
      if (!challenge.id) throw new Error("Firebase no devolvió el identificador del reto.");
    } catch (error) {
      setStatus(formStatus, error, "No se pudo enviar el reto.");
    } finally {
      submit.disabled = !friends.length;
    }
  });

  document.getElementById("pvp-accept-submit").addEventListener("click", async (event) => {
    const button = event.currentTarget;
    if (!pendingAcceptId) return;
    button.disabled = true;
    acceptStatus.textContent = "";
    try {
      await acceptPvpChallenge(pendingAcceptId, readStake(acceptKind, acceptAmount, acceptItem));
      window.location.href = `pvp.html?match=${encodeURIComponent(pendingAcceptId)}`;
    } catch (error) {
      setStatus(acceptStatus, error, "No se pudo aceptar el reto.");
    } finally {
      button.disabled = false;
    }
  });
  document.getElementById("pvp-accept-cancel").addEventListener("click", () => {
    pendingAcceptId = null;
    acceptPanel.hidden = true;
  });
  challengeList.addEventListener("click", (event) => void handleLobbyAction(event));
  document.getElementById("pvp-lock-stake").addEventListener("click", async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    matchStatus.textContent = "";
    try {
      applyPlayerUpdate(await lockPvpStake(matchId));
    } catch (error) {
      setStatus(matchStatus, error, "No se pudo bloquear tu apuesta.");
    } finally {
      button.disabled = false;
    }
  });
  document.getElementById("pvp-cancel-match").addEventListener("click", async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      await closePvpChallenge(matchId, "cancelled");
      applyPlayerUpdate(await refundPvpStake(matchId));
    } catch (error) {
      setStatus(matchStatus, error, "No se pudo cancelar la partida.");
    } finally {
      button.disabled = false;
    }
  });
  stakeKind.addEventListener("change", () => configureStakeFields(
    stakeKind,
    stakeAmount,
    stakeItem,
    document.getElementById("pvp-stake-value-label"),
    document.getElementById("pvp-stake-item-label")
  ));
  acceptKind.addEventListener("change", () => configureStakeFields(
    acceptKind,
    acceptAmount,
    acceptItem,
    document.getElementById("pvp-accept-value-label"),
    document.getElementById("pvp-accept-item-label")
  ));
  arena.addEventListener("click", (event) => {
    if (event.target === arena && arenaStarted) addFallingGift();
  });

  void loadFriends().catch((error) => {
    setStatus(formStatus, error, "No se pudieron cargar tus amigos.");
    friendSelect.replaceChildren(new Option("No se pudieron cargar los amigos", ""));
  });
  configureStakeFields(stakeKind, stakeAmount, stakeItem,
    document.getElementById("pvp-stake-value-label"),
    document.getElementById("pvp-stake-item-label"));
  configureStakeFields(acceptKind, acceptAmount, acceptItem,
    document.getElementById("pvp-accept-value-label"),
    document.getElementById("pvp-accept-item-label"));
  void subscribePvpChallenges((entries) => {
    challenges = entries;
    renderChallenges();
  }, (error) => setStatus(challengeFeedStatus, error, "No se pudieron actualizar los retos."))
    .then((unsubscribe) => {
      if (disposed) unsubscribe();
      else unsubscribeChallenges = unsubscribe;
    })
    .catch((error) => setStatus(challengeFeedStatus, error, "No se pudo conectar con los retos."));

  const requestedMatch = new URLSearchParams(window.location.search).get("match");
  if (requestedMatch) void openMatch(requestedMatch);
  window.addEventListener("pagehide", () => {
    disposed = true;
    if (unsubscribeChallenges) unsubscribeChallenges();
    if (unsubscribeMatch) unsubscribeMatch();
    stopArena();
    stopPresence();
  }, { once: true });
}
