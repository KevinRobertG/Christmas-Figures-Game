import { connectFirebase } from "./firebase.js";

const CHARACTER_IDS = new Set([
  "gingerbread",
  "snowman",
  "santa",
  "nutcracker",
  "mrs-claus"
]);
const MAX_COUNT = 10n ** 100n - 1n;
const MAX_MESSAGES = 50;
const MAX_GIFTS = 20;
const MAX_CHALLENGES = 20;
const ITEM_CONVERSION_REWARD = 100;
const chatThreads = new Map();

function requireUid(connection, message) {
  if (!connection?.uid) throw new Error(message);
  return connection.uid;
}

function friendshipId(firstUid, secondUid) {
  return [firstUid, secondUid].sort().join("__");
}

function count(value) {
  if (typeof value === "string" && /^\d{1,100}$/.test(value)) return BigInt(value);
  if (Number.isSafeInteger(value) && value >= 0) return BigInt(value);
  return 0n;
}

function addCount(value, amount) {
  const total = count(value) + BigInt(amount);
  return (total > MAX_COUNT ? MAX_COUNT : total).toString();
}

function subtractCount(value, amount) {
  const current = count(value);
  const decrement = BigInt(amount);
  if (decrement <= 0n || current < decrement) throw new Error("No tienes suficientes fondos para esta operación.");
  return (current - decrement).toString();
}

function normalizeAmount(value) {
  const amount = typeof value === "string" ? value.trim() : String(value);
  if (!/^[1-9]\d{0,99}$/.test(amount)) {
    throw new Error("La cantidad debe ser un número entero positivo.");
  }
  return amount;
}

function normalizeGift(gift) {
  if (gift?.kind === "stars" || gift?.kind === "money") {
    return { kind: gift.kind, amount: normalizeAmount(gift.amount) };
  }
  if (gift?.kind === "character" && CHARACTER_IDS.has(gift.itemId)) {
    return { kind: "character", itemId: gift.itemId };
  }
  throw new Error("El regalo seleccionado no es válido.");
}

function publicProfile(player, firestoreSdk) {
  return {
    id: player.id,
    ownerId: player.ownerId,
    name: player.name,
    searchName: player.searchName,
    description: player.description || "",
    stars: player.stars,
    round: player.round,
    collectionCount: Array.isArray(player.inventory) ? player.inventory.length : 0,
    updatedAt: firestoreSdk.serverTimestamp()
  };
}

function writeOwnPlayer(transaction, connection, player) {
  const { firestoreSdk, database } = connection;
  transaction.set(firestoreSdk.doc(database, "players", player.id), {
    ...player,
    updatedAt: firestoreSdk.serverTimestamp()
  });
  transaction.set(
    firestoreSdk.doc(database, "publicProfiles", player.id),
    publicProfile(player, firestoreSdk)
  );
}

async function getAcceptedFriendship(transaction, connection, otherUid) {
  if (typeof otherUid !== "string" || !otherUid || otherUid === connection.uid) {
    throw new Error("Selecciona a un amigo válido.");
  }
  const reference = connection.firestoreSdk.doc(
    connection.database,
    "friendships",
    friendshipId(connection.uid, otherUid)
  );
  const snapshot = await transaction.get(reference);
  if (!snapshot.exists() || snapshot.data().status !== "accepted") {
    throw new Error("Solo puedes interactuar con jugadores que ya sean tus amigos.");
  }
  return reference;
}

async function readOwnPlayer(transaction, connection) {
  const reference = connection.firestoreSdk.doc(
    connection.database,
    "players",
    connection.uid
  );
  const snapshot = await transaction.get(reference);
  if (!snapshot.exists()) throw new Error("No se encontró tu perfil en Firestore.");
  return { reference, player: snapshot.data() };
}

function acceptGift(player, gift) {
  const next = { ...player, inventory: [...(player.inventory || [])] };
  if (gift.kind === "stars" || gift.kind === "money") {
    const total = count(next[gift.kind]) + BigInt(gift.amount);
    if (total > MAX_COUNT) throw new Error("Tu saldo está en el límite. Libera espacio y vuelve a intentarlo.");
    next[gift.kind] = total.toString();
    return next;
  }
  if (next.inventory.includes(gift.itemId)) {
    throw new Error("Ya tienes esta figura. Puedes rechazar el regalo para que tu amigo lo recupere.");
  }
  if (next.inventory.length >= 5) {
    throw new Error("Tu inventario está lleno. Regala una figura y vuelve a aceptar este regalo.");
  }
  next.inventory.push(gift.itemId);
  return next;
}

function adjustPlayer(player, stake, direction) {
  const next = { ...player, inventory: [...(player.inventory || [])] };
  if (stake.kind === "stars" || stake.kind === "money") {
    const updated = direction === "remove"
      ? subtractCount(next[stake.kind], stake.amount)
      : addCount(next[stake.kind], stake.amount);
    next[stake.kind] = updated;
    return next;
  }

  if (direction === "remove") {
    const index = next.inventory.indexOf(stake.itemId);
    if (index < 0) throw new Error("No tienes la figura elegida en tu inventario.");
    next.inventory.splice(index, 1);
    return next;
  }

  if (next.inventory.includes(stake.itemId) || next.inventory.length >= 5) {
    next.money = addCount(next.money, ITEM_CONVERSION_REWARD);
  } else {
    next.inventory.push(stake.itemId);
  }
  return next;
}

function mapDocument(snapshot) {
  return { id: snapshot.id, ...snapshot.data() };
}

export async function subscribeIncomingFriendRequests(onUpdate, onError) {
  const connection = await connectFirebase();
  const uid = requireUid(connection, "Debes iniciar sesión para recibir solicitudes.");
  const { firestoreSdk, database } = connection;
  const requests = firestoreSdk.query(
    firestoreSdk.collection(database, "friendships"),
    firestoreSdk.where("recipientUid", "==", uid),
    firestoreSdk.where("status", "==", "pending"),
    firestoreSdk.orderBy("createdAt", "desc"),
    firestoreSdk.limit(10)
  );
  return firestoreSdk.onSnapshot(
    requests,
    (snapshot) => onUpdate(snapshot.docs.map(mapDocument)),
    onError
  );
}

export async function sendGift(recipientUid, gift) {
  const connection = await connectFirebase();
  const uid = requireUid(connection, "Debes iniciar sesión para enviar regalos.");
  const normalizedGift = normalizeGift(gift);
  const { firestoreSdk, database } = connection;
  const giftReference = firestoreSdk.doc(firestoreSdk.collection(database, "gifts"));
  const pendingGift = {
    senderUid: uid,
    recipientUid,
    ...normalizedGift,
    status: "pending",
    createdAt: firestoreSdk.serverTimestamp(),
    updatedAt: firestoreSdk.serverTimestamp()
  };

  return firestoreSdk.runTransaction(database, async (transaction) => {
    await getAcceptedFriendship(transaction, connection, recipientUid);
    const { player } = await readOwnPlayer(transaction, connection);
    const updatedPlayer = adjustPlayer(player, normalizedGift, "remove");
    writeOwnPlayer(transaction, connection, updatedPlayer);
    transaction.set(giftReference, pendingGift);
    return { gift: { id: giftReference.id, ...pendingGift }, player: updatedPlayer };
  });
}

export async function subscribeGifts(onUpdate, onError) {
  const connection = await connectFirebase();
  const uid = requireUid(connection, "Debes iniciar sesión para ver tus regalos.");
  const { firestoreSdk, database } = connection;
  const collection = firestoreSdk.collection(database, "gifts");
  let receivedGifts = [];
  let sentGifts = [];
  const emit = () => onUpdate({ received: receivedGifts, sent: sentGifts });
  const unsubscribeReceived = firestoreSdk.onSnapshot(
    firestoreSdk.query(
      collection,
      firestoreSdk.where("recipientUid", "==", uid),
      firestoreSdk.orderBy("createdAt", "desc"),
      firestoreSdk.limit(MAX_GIFTS)
    ),
    (snapshot) => {
      receivedGifts = snapshot.docs.map(mapDocument);
      emit();
    },
    onError
  );
  const unsubscribeSent = firestoreSdk.onSnapshot(
    firestoreSdk.query(
      collection,
      firestoreSdk.where("senderUid", "==", uid),
      firestoreSdk.orderBy("createdAt", "desc"),
      firestoreSdk.limit(MAX_GIFTS)
    ),
    (snapshot) => {
      sentGifts = snapshot.docs.map(mapDocument);
      emit();
    },
    onError
  );
  return () => {
    unsubscribeReceived();
    unsubscribeSent();
  };
}

export async function subscribeIncomingGifts(onUpdate, onError) {
  const connection = await connectFirebase();
  const uid = requireUid(connection, "Debes iniciar sesión para recibir regalos.");
  const { firestoreSdk, database } = connection;
  return firestoreSdk.onSnapshot(
    firestoreSdk.query(
      firestoreSdk.collection(database, "gifts"),
      firestoreSdk.where("recipientUid", "==", uid),
      firestoreSdk.where("status", "==", "pending"),
      firestoreSdk.orderBy("createdAt", "desc"),
      firestoreSdk.limit(10)
    ),
    (snapshot) => onUpdate(snapshot.docs.map(mapDocument)),
    onError
  );
}

async function updateGiftStatus(giftId, status) {
  const connection = await connectFirebase();
  const uid = requireUid(connection, "Debes iniciar sesión para gestionar regalos.");
  const { firestoreSdk, database } = connection;
  const giftReference = firestoreSdk.doc(database, "gifts", giftId);
  return firestoreSdk.runTransaction(database, async (transaction) => {
    const snapshot = await transaction.get(giftReference);
    if (!snapshot.exists()) throw new Error("El regalo ya no está disponible.");
    const gift = snapshot.data();
    if (gift.recipientUid !== uid || gift.status !== "pending") {
      throw new Error("Este regalo ya fue gestionado o no te pertenece.");
    }

    if (status === "declined") {
      transaction.update(giftReference, {
        status,
        updatedAt: firestoreSdk.serverTimestamp()
      });
      return null;
    }

    const { player } = await readOwnPlayer(transaction, connection);
    const updatedPlayer = acceptGift(player, gift);
    writeOwnPlayer(transaction, connection, updatedPlayer);
    transaction.update(giftReference, {
      status: "claimed",
      claimedAt: firestoreSdk.serverTimestamp(),
      updatedAt: firestoreSdk.serverTimestamp()
    });
    return updatedPlayer;
  });
}

export const claimGift = (giftId) => updateGiftStatus(giftId, "claimed");
export const declineGift = (giftId) => updateGiftStatus(giftId, "declined");

export async function refundDeclinedGift(giftId) {
  const connection = await connectFirebase();
  const uid = requireUid(connection, "Debes iniciar sesión para recuperar un regalo.");
  const { firestoreSdk, database } = connection;
  const giftReference = firestoreSdk.doc(database, "gifts", giftId);
  return firestoreSdk.runTransaction(database, async (transaction) => {
    const snapshot = await transaction.get(giftReference);
    if (!snapshot.exists()) throw new Error("No se encontró el regalo.");
    const gift = snapshot.data();
    if (gift.senderUid !== uid || gift.status !== "declined") {
      throw new Error("Solo puedes recuperar un regalo que el destinatario rechazó.");
    }
    const { player } = await readOwnPlayer(transaction, connection);
    const updatedPlayer = adjustPlayer(player, gift, "add");
    writeOwnPlayer(transaction, connection, updatedPlayer);
    transaction.update(giftReference, {
      status: "refunded",
      updatedAt: firestoreSdk.serverTimestamp()
    });
    return updatedPlayer;
  });
}

export async function listAcceptedFriends() {
  const connection = await connectFirebase();
  const uid = requireUid(connection, "Debes iniciar sesión para ver tus amigos.");
  const { firestoreSdk, database } = connection;
  const relationships = await Promise.all([
    firestoreSdk.getDocs(firestoreSdk.query(
      firestoreSdk.collection(database, "friendships"),
      firestoreSdk.where("senderUid", "==", uid),
      firestoreSdk.where("status", "==", "accepted"),
      firestoreSdk.limit(50)
    )),
    firestoreSdk.getDocs(firestoreSdk.query(
      firestoreSdk.collection(database, "friendships"),
      firestoreSdk.where("recipientUid", "==", uid),
      firestoreSdk.where("status", "==", "accepted"),
      firestoreSdk.limit(50)
    ))
  ]);
  return [...relationships[0].docs, ...relationships[1].docs]
    .map(mapDocument)
    .map((relationship) => ({
      uid: relationship.senderUid === uid ? relationship.recipientUid : relationship.senderUid,
      relationshipId: relationship.id
    }));
}

function chatIdFor(firstUid, secondUid) {
  return [firstUid, secondUid].sort().join("__");
}

async function ensureChatThread(connection, otherUid) {
  const { firestoreSdk, database, uid } = connection;
  if (typeof otherUid !== "string" || !otherUid || otherUid === uid) {
    throw new Error("Selecciona a un amigo válido.");
  }
  const threadId = chatIdFor(uid, otherUid);
  const threadReference = firestoreSdk.doc(database, "chats", threadId);
  const cacheKey = `${uid}:${threadId}`;
  let threadPromise = chatThreads.get(cacheKey);
  if (!threadPromise) {
    threadPromise = (async () => {
      const friendship = await firestoreSdk.getDoc(
        firestoreSdk.doc(database, "friendships", friendshipId(uid, otherUid))
      );
      if (!friendship.exists() || friendship.data().status !== "accepted") {
        throw new Error("Solo puedes chatear con amigos que hayan aceptado tu solicitud.");
      }
      await firestoreSdk.setDoc(
        threadReference,
        { members: [uid, otherUid].sort() },
        { merge: true }
      );
      return { threadId, threadReference };
    })();
    chatThreads.set(cacheKey, threadPromise);
  }
  try {
    return await threadPromise;
  } catch (error) {
    if (chatThreads.get(cacheKey) === threadPromise) chatThreads.delete(cacheKey);
    throw error;
  }
}

export async function subscribeChatMessages(otherUid, onUpdate, onError) {
  const connection = await connectFirebase();
  requireUid(connection, "Debes iniciar sesión para usar el chat.");
  const { firestoreSdk, database } = connection;
  const { threadId } = await ensureChatThread(connection, otherUid);
  const messages = firestoreSdk.query(
    firestoreSdk.collection(database, "chats", threadId, "messages"),
    firestoreSdk.orderBy("createdAt", "desc"),
    firestoreSdk.limit(MAX_MESSAGES)
  );
  return firestoreSdk.onSnapshot(
    messages,
    (snapshot) => onUpdate(snapshot.docs.map(mapDocument).reverse()),
    onError
  );
}

export async function sendChatMessage(otherUid, rawText) {
  const connection = await connectFirebase();
  const uid = requireUid(connection, "Debes iniciar sesión para enviar mensajes.");
  const text = typeof rawText === "string" ? rawText.trim() : "";
  if (!text || text.length > 1000) throw new Error("El mensaje debe tener entre 1 y 1000 caracteres.");
  const { firestoreSdk, database } = connection;
  const { threadId } = await ensureChatThread(connection, otherUid);
  await firestoreSdk.addDoc(
    firestoreSdk.collection(database, "chats", threadId, "messages"),
    { senderUid: uid, text, createdAt: firestoreSdk.serverTimestamp() }
  );
}

export async function setChatTyping(otherUid, isTyping) {
  const connection = await connectFirebase();
  const uid = requireUid(connection, "Debes iniciar sesión para usar el chat.");
  const { firestoreSdk, database } = connection;
  const { threadId } = await ensureChatThread(connection, otherUid);
  await firestoreSdk.setDoc(
    firestoreSdk.doc(database, "chats", threadId, "typing", uid),
    { uid, isTyping: Boolean(isTyping), updatedAt: firestoreSdk.serverTimestamp() },
    { merge: true }
  );
}

export async function subscribeChatTyping(otherUid, onUpdate, onError) {
  const connection = await connectFirebase();
  const uid = requireUid(connection, "Debes iniciar sesión para usar el chat.");
  const { firestoreSdk, database } = connection;
  const { threadId } = await ensureChatThread(connection, otherUid);
  return firestoreSdk.onSnapshot(
    firestoreSdk.doc(database, "chats", threadId, "typing", otherUid),
    (snapshot) => {
      const data = snapshot.exists() ? snapshot.data() : null;
      const updatedAt = data?.updatedAt?.toMillis?.() || 0;
      onUpdate(Boolean(data?.isTyping && Date.now() - updatedAt < 5000 && otherUid !== uid));
    },
    onError
  );
}

export async function writePresence(status = "online") {
  const connection = await connectFirebase();
  const uid = requireUid(connection, "Debes iniciar sesión para actualizar tu estado.");
  if (status !== "online" && status !== "offline") throw new Error("Estado de presencia no válido.");
  const { firestoreSdk, database } = connection;
  await firestoreSdk.setDoc(
    firestoreSdk.doc(database, "presence", uid),
    { uid, status, updatedAt: firestoreSdk.serverTimestamp() },
    { merge: true }
  );
}

export function startPresence() {
  let active = true;
  let saving = false;
  const update = async () => {
    if (!active || saving || document.visibilityState === "hidden") return;
    saving = true;
    try {
      await writePresence("online");
    } catch (error) {
      console.error("No se pudo actualizar la presencia del jugador.", error);
    } finally {
      saving = false;
    }
  };
  void update();
  const interval = window.setInterval(update, 60000);
  const onVisibilityChange = () => {
    if (document.visibilityState === "visible") void update();
  };
  document.addEventListener("visibilitychange", onVisibilityChange);
  return () => {
    active = false;
    window.clearInterval(interval);
    document.removeEventListener("visibilitychange", onVisibilityChange);
  };
}

export async function subscribeFriendPresence(friendUid, onUpdate, onError) {
  const connection = await connectFirebase();
  const uid = requireUid(connection, "Debes iniciar sesión para ver estados.");
  const { firestoreSdk, database } = connection;
  const friendship = await firestoreSdk.getDoc(
    firestoreSdk.doc(database, "friendships", friendshipId(uid, friendUid))
  );
  if (!friendship.exists() || friendship.data().status !== "accepted") {
    throw new Error("Solo puedes ver el estado de tus amigos.");
  }
  return firestoreSdk.onSnapshot(
    firestoreSdk.doc(database, "presence", friendUid),
    (snapshot) => {
      const data = snapshot.exists() ? snapshot.data() : null;
      const updatedAt = data?.updatedAt?.toMillis?.() || 0;
      const online = data?.status === "online" && Date.now() - updatedAt < 120000;
      onUpdate({ online, lastSeen: updatedAt, uid: friendUid });
    },
    onError
  );
}

export function normalizePvpStake(stake) {
  return normalizeGift(stake);
}

export async function createPvpChallenge(opponentUid, stake) {
  const connection = await connectFirebase();
  const uid = requireUid(connection, "Debes iniciar sesión para retar a un amigo.");
  const normalizedStake = normalizePvpStake(stake);
  const { firestoreSdk, database } = connection;
  const challengeReference = firestoreSdk.doc(
    firestoreSdk.collection(database, "pvpChallenges")
  );
  return firestoreSdk.runTransaction(database, async (transaction) => {
    await getAcceptedFriendship(transaction, connection, opponentUid);
    const challenge = {
      challengerUid: uid,
      opponentUid,
      members: [uid, opponentUid].sort(),
      challengerStake: normalizedStake,
      status: "pending",
      createdAt: firestoreSdk.serverTimestamp(),
      updatedAt: firestoreSdk.serverTimestamp()
    };
    transaction.set(challengeReference, challenge);
    return { id: challengeReference.id, ...challenge };
  });
}

export async function acceptPvpChallenge(challengeId, stake) {
  const connection = await connectFirebase();
  const uid = requireUid(connection, "Debes iniciar sesión para aceptar retos.");
  const opponentStake = normalizePvpStake(stake);
  const { firestoreSdk, database } = connection;
  const reference = firestoreSdk.doc(database, "pvpChallenges", challengeId);
  return firestoreSdk.runTransaction(database, async (transaction) => {
    const snapshot = await transaction.get(reference);
    if (!snapshot.exists()) throw new Error("El reto ya no existe.");
    const challenge = snapshot.data();
    if (challenge.opponentUid !== uid || challenge.status !== "pending") {
      throw new Error("Este reto ya fue respondido o no está dirigido a tu cuenta.");
    }
    transaction.update(reference, {
      opponentStake,
      status: "accepted",
      updatedAt: firestoreSdk.serverTimestamp()
    });
  });
}

export async function loadPvpChallenges() {
  const connection = await connectFirebase();
  const uid = requireUid(connection, "Debes iniciar sesión para ver los retos.");
  const { firestoreSdk, database } = connection;
  const snapshot = await firestoreSdk.getDocs(firestoreSdk.query(
    firestoreSdk.collection(database, "pvpChallenges"),
    firestoreSdk.where("members", "array-contains", uid),
    firestoreSdk.orderBy("createdAt", "desc"),
    firestoreSdk.limit(MAX_CHALLENGES)
  ));
  return snapshot.docs.map(mapDocument);
}

export async function subscribePvpChallenges(onUpdate, onError) {
  const connection = await connectFirebase();
  const uid = requireUid(connection, "Debes iniciar sesión para recibir retos.");
  const { firestoreSdk, database } = connection;
  return firestoreSdk.onSnapshot(
    firestoreSdk.query(
      firestoreSdk.collection(database, "pvpChallenges"),
      firestoreSdk.where("members", "array-contains", uid),
      firestoreSdk.orderBy("createdAt", "desc"),
      firestoreSdk.limit(MAX_CHALLENGES)
    ),
    (snapshot) => onUpdate(snapshot.docs.map(mapDocument)),
    onError
  );
}

export async function lockPvpStake(challengeId) {
  const connection = await connectFirebase();
  const uid = requireUid(connection, "Debes iniciar sesión para bloquear la apuesta.");
  const { firestoreSdk, database } = connection;
  const challengeReference = firestoreSdk.doc(database, "pvpChallenges", challengeId);
  const escrowReference = firestoreSdk.doc(database, "pvpChallenges", challengeId, "escrows", uid);
  return firestoreSdk.runTransaction(database, async (transaction) => {
    const challengeSnapshot = await transaction.get(challengeReference);
    const escrowSnapshot = await transaction.get(escrowReference);
    if (!challengeSnapshot.exists() || challengeSnapshot.data().status !== "accepted") {
      throw new Error("El reto no está listo para bloquear la apuesta.");
    }
    if (escrowSnapshot.exists()) return null;
    const challenge = challengeSnapshot.data();
    const stake = challenge.challengerUid === uid
      ? challenge.challengerStake
      : challenge.opponentUid === uid
        ? challenge.opponentStake
        : null;
    if (!stake) throw new Error("No formas parte de este reto.");
    const { player } = await readOwnPlayer(transaction, connection);
    const updatedPlayer = adjustPlayer(player, stake, "remove");
    writeOwnPlayer(transaction, connection, updatedPlayer);
    transaction.set(escrowReference, {
      uid,
      stake,
      status: "locked",
      createdAt: firestoreSdk.serverTimestamp()
    });
    return updatedPlayer;
  });
}

export async function closePvpChallenge(challengeId, action = "cancelled") {
  const connection = await connectFirebase();
  const uid = requireUid(connection, "Debes iniciar sesión para gestionar retos.");
  if (!["cancelled", "declined"].includes(action)) throw new Error("Acción de reto no válida.");
  const { firestoreSdk, database } = connection;
  const reference = firestoreSdk.doc(database, "pvpChallenges", challengeId);
  const ownEscrowReference = firestoreSdk.doc(
    database,
    "pvpChallenges",
    challengeId,
    "escrows",
    uid
  );
  return firestoreSdk.runTransaction(database, async (transaction) => {
    const [snapshot, ownEscrow] = await Promise.all([
      transaction.get(reference),
      transaction.get(ownEscrowReference)
    ]);
    if (!snapshot.exists()) return null;
    const challenge = snapshot.data();
    if (!challenge.members?.includes(uid)) throw new Error("No formas parte de este reto.");
    const opponentUid = challenge.members.find((memberUid) => memberUid !== uid);
    const opponentEscrowReference = firestoreSdk.doc(
      database,
      "pvpChallenges",
      challengeId,
      "escrows",
      opponentUid
    );
    const [opponentEscrow, ownScore, opponentScore] = await Promise.all([
      transaction.get(opponentEscrowReference),
      transaction.get(firestoreSdk.doc(database, "pvpChallenges", challengeId, "scores", uid)),
      transaction.get(firestoreSdk.doc(
        database,
        "pvpChallenges",
        challengeId,
        "scores",
        opponentUid
      ))
    ]);
    if (ownScore.data()?.finished && opponentScore.data()?.finished) {
      throw new Error("Ambos jugadores terminaron; la apuesta ya debe repartirse.");
    }
    if (ownEscrow.exists() && opponentEscrow.exists()) {
      const opponentLockedAt = opponentEscrow.data().createdAt?.toMillis?.() || 0;
      const ownLockedAt = ownEscrow.data().createdAt?.toMillis?.() || 0;
      const lockedAt = Math.max(opponentLockedAt, ownLockedAt);
      const timedOut = lockedAt > 0 && Date.now() > lockedAt + 105000;
      if (!timedOut) throw new Error("No se puede cancelar una partida que ya comenzó.");
    }
    if (challenge.status !== "pending" && challenge.status !== "accepted") {
      throw new Error("La partida ya no se puede cancelar.");
    }
    if (action === "declined" && challenge.opponentUid !== uid) {
      throw new Error("Solo el destinatario puede rechazar el reto.");
    }
    transaction.update(reference, {
      status: action,
      updatedAt: firestoreSdk.serverTimestamp()
    });
    return ownEscrow.exists() ? ownEscrow.data() : null;
  });
}

export async function refundPvpStake(challengeId) {
  const connection = await connectFirebase();
  const uid = requireUid(connection, "Debes iniciar sesión para recuperar la apuesta.");
  const { firestoreSdk, database } = connection;
  const challengeReference = firestoreSdk.doc(database, "pvpChallenges", challengeId);
  const escrowReference = firestoreSdk.doc(database, "pvpChallenges", challengeId, "escrows", uid);
  const settlementReference = firestoreSdk.doc(database, "pvpChallenges", challengeId, "settlements", uid);
  return firestoreSdk.runTransaction(database, async (transaction) => {
    const [challengeSnapshot, escrowSnapshot, settlementSnapshot] = await Promise.all([
      transaction.get(challengeReference),
      transaction.get(escrowReference),
      transaction.get(settlementReference)
    ]);
    if (!challengeSnapshot.exists() || !escrowSnapshot.exists()) return null;
    const status = challengeSnapshot.data().status;
    if (!["cancelled", "declined"].includes(status)) {
      throw new Error("La apuesta solo se devuelve si el reto se canceló.");
    }
    if (settlementSnapshot.exists()) return null;
    const { player } = await readOwnPlayer(transaction, connection);
    const updatedPlayer = adjustPlayer(player, escrowSnapshot.data().stake, "add");
    writeOwnPlayer(transaction, connection, updatedPlayer);
    transaction.set(settlementReference, {
      uid,
      outcome: "refunded",
      updatedAt: firestoreSdk.serverTimestamp()
    });
    return updatedPlayer;
  });
}

export async function submitPvpScore(challengeId, score, finished = false) {
  const connection = await connectFirebase();
  const uid = requireUid(connection, "Debes iniciar sesión para enviar el resultado.");
  if (!Number.isSafeInteger(score) || score < 0 || score > 10000) {
    throw new Error("El resultado de la partida no es válido.");
  }
  const { firestoreSdk, database } = connection;
  const reference = firestoreSdk.doc(database, "pvpChallenges", challengeId, "scores", uid);
  await firestoreSdk.setDoc(reference, {
    uid,
    score,
    finished: Boolean(finished),
    updatedAt: firestoreSdk.serverTimestamp()
  }, { merge: true });
}

export async function settlePvpChallenge(challengeId) {
  const connection = await connectFirebase();
  const uid = requireUid(connection, "Debes iniciar sesión para cobrar el resultado.");
  const { firestoreSdk, database } = connection;
  const challengeReference = firestoreSdk.doc(database, "pvpChallenges", challengeId);
  const settlementReference = firestoreSdk.doc(database, "pvpChallenges", challengeId, "settlements", uid);
  return firestoreSdk.runTransaction(database, async (transaction) => {
    const challengeSnapshot = await transaction.get(challengeReference);
    if (!challengeSnapshot.exists()) throw new Error("El reto ya no existe.");
    const challenge = challengeSnapshot.data();
    if (!challenge.members?.includes(uid)) throw new Error("No formas parte de este reto.");
    if (challenge.status !== "accepted") throw new Error("Este reto ya no está activo.");
    const scoreReferences = challenge.members.map((memberUid) =>
      firestoreSdk.doc(database, "pvpChallenges", challengeId, "scores", memberUid)
    );
    const escrowReferences = challenge.members.map((memberUid) =>
      firestoreSdk.doc(database, "pvpChallenges", challengeId, "escrows", memberUid)
    );
    const [ownSettlement, ...records] = await Promise.all([
      transaction.get(settlementReference),
      ...scoreReferences.map((reference) => transaction.get(reference)),
      ...escrowReferences.map((reference) => transaction.get(reference))
    ]);
    if (ownSettlement.exists()) return null;
    const scores = records.slice(0, 2);
    const escrows = records.slice(2);
    if (scores.some((snapshot) => !snapshot.exists()) || escrows.some((snapshot) => !snapshot.exists())) {
      throw new Error("Ambos jugadores deben terminar antes de repartir la apuesta.");
    }
    const [firstScore, secondScore] = scores.map((snapshot) => snapshot.data().score);
    const outcome = firstScore === secondScore
      ? "tie"
      : firstScore > secondScore
        ? challenge.members[0]
        : challenge.members[1];
    let updatedPlayer = null;
    if (outcome === "tie") {
      const { player } = await readOwnPlayer(transaction, connection);
      const ownEscrow = escrows[challenge.members.indexOf(uid)].data();
      updatedPlayer = adjustPlayer(player, ownEscrow.stake, "add");
    } else if (outcome === uid) {
      const { player } = await readOwnPlayer(transaction, connection);
      updatedPlayer = escrows.reduce(
        (current, escrow) => adjustPlayer(current, escrow.data().stake, "add"),
        player
      );
    }
    if (updatedPlayer) {
      writeOwnPlayer(transaction, connection, updatedPlayer);
    }
    transaction.set(settlementReference, {
      uid,
      outcome: outcome === "tie" ? "tie" : outcome === uid ? "winner" : "loser",
      updatedAt: firestoreSdk.serverTimestamp()
    });
    return { outcome: outcome === "tie" ? "tie" : outcome === uid ? "winner" : "loser", player: updatedPlayer };
  });
}

export async function markPvpChallengeCompleted(challengeId) {
  const connection = await connectFirebase();
  const uid = requireUid(connection, "Debes iniciar sesión para cerrar el reto.");
  const { firestoreSdk, database } = connection;
  const challengeReference = firestoreSdk.doc(database, "pvpChallenges", challengeId);
  return firestoreSdk.runTransaction(database, async (transaction) => {
    const challengeSnapshot = await transaction.get(challengeReference);
    if (!challengeSnapshot.exists()) return false;
    const challenge = challengeSnapshot.data();
    if (!challenge.members?.includes(uid)) throw new Error("No formas parte de este reto.");
    if (challenge.status === "completed") return true;
    if (challenge.status !== "accepted") return false;
    const settlementReferences = challenge.members.map((memberUid) =>
      firestoreSdk.doc(database, "pvpChallenges", challengeId, "settlements", memberUid)
    );
    const settlements = await Promise.all(
      settlementReferences.map((reference) => transaction.get(reference))
    );
    if (settlements.some((snapshot) => !snapshot.exists())) return false;
    transaction.update(challengeReference, {
      status: "completed",
      updatedAt: firestoreSdk.serverTimestamp()
    });
    return true;
  });
}

export async function subscribePvpMatch(challengeId, onUpdate, onError) {
  const connection = await connectFirebase();
  const uid = requireUid(connection, "Debes iniciar sesión para entrar al PvP.");
  const { firestoreSdk, database } = connection;
  const challengeReference = firestoreSdk.doc(database, "pvpChallenges", challengeId);
  const [challengeSnapshot, escrowSnapshot, scoreSnapshot] = await Promise.all([
    firestoreSdk.getDoc(challengeReference),
    firestoreSdk.getDocs(firestoreSdk.query(
      firestoreSdk.collection(database, "pvpChallenges", challengeId, "escrows"),
      firestoreSdk.limit(2)
    )),
    firestoreSdk.getDocs(firestoreSdk.query(
      firestoreSdk.collection(database, "pvpChallenges", challengeId, "scores"),
      firestoreSdk.limit(2)
    ))
  ]);
  if (!challengeSnapshot.exists() || !challengeSnapshot.data().members?.includes(uid)) {
    throw new Error("No tienes acceso a esta partida.");
  }
  let challenge = mapDocument(challengeSnapshot);
  let escrows = escrowSnapshot.docs.map(mapDocument);
  let scores = scoreSnapshot.docs.map(mapDocument);
  const emit = () => onUpdate({ challenge, escrows, scores });
  const subscriptions = [
    firestoreSdk.onSnapshot(challengeReference, (snapshot) => {
      if (snapshot.exists()) challenge = mapDocument(snapshot);
      emit();
    }, onError),
    firestoreSdk.onSnapshot(
      firestoreSdk.query(
        firestoreSdk.collection(database, "pvpChallenges", challengeId, "escrows"),
        firestoreSdk.limit(2)
      ),
      (snapshot) => {
        escrows = snapshot.docs.map(mapDocument);
        emit();
      },
      onError
    ),
    firestoreSdk.onSnapshot(
      firestoreSdk.query(
        firestoreSdk.collection(database, "pvpChallenges", challengeId, "scores"),
        firestoreSdk.limit(2)
      ),
      (snapshot) => {
        scores = snapshot.docs.map(mapDocument);
        emit();
      },
      onError
    )
  ];
  return () => subscriptions.forEach((unsubscribe) => unsubscribe());
}
