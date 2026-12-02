import { clearCurrentPlayer } from "../core/storage.js";
import { GAME } from "../core/config.js";
import { compareCounts } from "../core/utils.js";
import { applyCollection } from "../game/game-rules.js";
import { getShopItem, isCosmeticId, MAX_SHIELD_CHARGES } from "../data/shop.js";

const FIREBASE_CONFIG = Object.freeze({
  apiKey: "AIzaSyDvFpRQIUH_wI7fPH4yjtFRY5cmq2zheUc",
  authDomain: "christmas-figures-game.firebaseapp.com",
  projectId: "christmas-figures-game",
  appId: "1:388643513481:web:741493eb2b9328bad65258"
});

const PLAYER_NAME_PATTERN = /^[\p{L}\p{M}0-9][\p{L}\p{M}0-9 _'-]{1,17}$/u;
const ALLOWED_CHARACTER_IDS = new Set([
  "gingerbread",
  "snowman",
  "santa",
  "nutcracker",
  "mrs-claus"
]);
let firebasePromise;

export function isFirebaseConfigured() {
  return Object.values(FIREBASE_CONFIG).every((value) => value.length > 0);
}

async function getFirebaseConnection() {
  if (!isFirebaseConfigured()) return null;
  if (!firebasePromise) firebasePromise = createFirebaseConnection();
  return firebasePromise;
}

export async function connectFirebase() {
  const connection = await getFirebaseConnection();
  if (!connection) return null;
  await connection.auth.authStateReady();
  return { ...connection, uid: connection.auth.currentUser?.uid || null };
}

async function createFirebaseConnection() {
  const version = "11.0.2";
  const [appSdk, authSdk, firestoreSdk] = await Promise.all([
    import(`https://www.gstatic.com/firebasejs/${version}/firebase-app.js`),
    import(`https://www.gstatic.com/firebasejs/${version}/firebase-auth.js`),
    import(`https://www.gstatic.com/firebasejs/${version}/firebase-firestore.js`)
  ]);
  const app = appSdk.initializeApp(FIREBASE_CONFIG);
  const auth = authSdk.getAuth(app);
  const database = firestoreSdk.getFirestore(app);
  return { auth, authSdk, database, firestoreSdk };
}

export async function authenticateAccount(email, password, mode) {
  const connection = await getFirebaseConnection();
  if (!connection) throw new Error("Firebase no está configurado.");
  await connection.auth.authStateReady();
  const previousUser = connection.auth.currentUser;
  const authenticate = mode === "register"
    ? connection.authSdk.createUserWithEmailAndPassword
    : connection.authSdk.signInWithEmailAndPassword;
  const credential = await authenticate(connection.auth, email, password);
  return {
    uid: credential.user.uid,
    previousUid: previousUser?.uid || null,
    previousUserIsAnonymous: previousUser?.isAnonymous || false
  };
}

function normalizePlayerName(value, fallback = "Jugador") {
  const name = typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
  return PLAYER_NAME_PATTERN.test(name) ? name : fallback;
}

function requestedPlayerName(value) {
  if (value == null) return null;
  if (typeof value !== "string") {
    const error = new Error("El nombre de jugador no es válido.");
    error.code = "player/invalid-name";
    throw error;
  }
  if (value.trim() === "") return null;
  const name = value.trim().replace(/\s+/g, " ");
  if (!PLAYER_NAME_PATTERN.test(name)) {
    const error = new Error("El nombre debe tener entre 2 y 18 caracteres válidos.");
    error.code = "player/invalid-name";
    throw error;
  }
  return name;
}

function normalizeCount(value) {
  if (typeof value === "string" && /^\d{1,100}$/.test(value)) return value;
  if (Number.isSafeInteger(value) && value >= 0) return String(value);
  return "0";
}

function normalizePlayer(uid, data, requestedName, fallbackName) {
  const name = requestedName || normalizePlayerName(data?.name, fallbackName);
  const description = typeof data?.description === "string"
    ? data.description.trim().slice(0, 280)
    : "";
  const inventory = Array.isArray(data?.inventory)
    ? [...new Set(data.inventory.filter((id) => ALLOWED_CHARACTER_IDS.has(id)))]
    : [];
  const cosmetics = Array.isArray(data?.cosmetics)
    ? [...new Set(data.cosmetics.filter((id) => isCosmeticId(id)))]
    : [];
  const activeCosmetic = data?.activeCosmetic === "classic" || cosmetics.includes(data?.activeCosmetic)
    ? data.activeCosmetic
    : "classic";
  return {
    id: uid,
    ownerId: uid,
    name,
    searchName: name.toLowerCase(),
    description,
    stars: normalizeCount(data?.stars),
    money: normalizeCount(data?.money),
    health: Number.isSafeInteger(data?.health) && data.health >= 1 && data.health <= GAME.maxHealth
      ? data.health
      : GAME.maxHealth,
    round: Number.isSafeInteger(data?.round) && data.round >= 1 ? data.round : 1,
    inventory,
    cosmetics,
    activeCosmetic,
    shieldCharges: Number.isSafeInteger(data?.shieldCharges)
      ? Math.min(MAX_SHIELD_CHARGES, Math.max(0, data.shieldCharges))
      : 0
  };
}

function publicProfileData(player) {
  return {
    id: player.id,
    ownerId: player.ownerId,
    name: player.name,
    searchName: player.searchName,
    description: player.description,
    stars: player.stars,
    round: player.round,
    collectionCount: player.inventory.length
  };
}

function writePublicProfile(transaction, profileRef, player, firestoreSdk) {
  transaction.set(profileRef, {
    ...publicProfileData(player),
    updatedAt: firestoreSdk.serverTimestamp()
  });
}

function defaultPlayerName(connection) {
  const emailName = connection.auth.currentUser?.email?.split("@")[0]
    ?.replace(/[^\p{L}\p{M}0-9 ]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 18);
  return normalizePlayerName(emailName, "Invitado");
}

export async function loadAccountPlayer(name = null) {
  const connection = await connectFirebase();
  if (!connection?.uid) throw new Error("Debes iniciar sesión para cargar tu progreso.");
  const requestedName = requestedPlayerName(name);
  const fallbackName = defaultPlayerName(connection);
  const { firestoreSdk, database, uid } = connection;
  const playerRef = firestoreSdk.doc(database, "players", uid);
  const publicProfileRef = firestoreSdk.doc(database, "publicProfiles", uid);
  const legacyQuery = await firestoreSdk.getDocs(firestoreSdk.query(
    firestoreSdk.collection(database, "players"),
    firestoreSdk.where("ownerId", "==", uid)
  ));

  return firestoreSdk.runTransaction(database, async (transaction) => {
    const currentSnapshot = await transaction.get(playerRef);
    if (currentSnapshot.exists()) {
      const player = normalizePlayer(uid, currentSnapshot.data(), requestedName, fallbackName);
      transaction.set(playerRef, { ...player, updatedAt: firestoreSdk.serverTimestamp() });
      writePublicProfile(transaction, publicProfileRef, player, firestoreSdk);
      return player;
    }

    const legacyPlayers = [];
    for (const entry of legacyQuery.docs) {
      if (entry.id === uid) continue;
      const legacySnapshot = await transaction.get(entry.ref);
      if (!legacySnapshot.exists()) continue;
      const legacyData = legacySnapshot.data();
      if (legacyData.ownerId === uid && legacyData.id === entry.id) {
        legacyPlayers.push({ reference: entry.ref, data: legacyData });
      }
    }
    legacyPlayers.sort((left, right) => compareCounts(right.data.stars, left.data.stars));
    const legacyPlayer = legacyPlayers[0];
    const player = normalizePlayer(uid, legacyPlayer?.data, requestedName, fallbackName);
    transaction.set(playerRef, { ...player, updatedAt: firestoreSdk.serverTimestamp() });
    writePublicProfile(transaction, publicProfileRef, player, firestoreSdk);
    for (const legacy of legacyPlayers) transaction.delete(legacy.reference);
    return player;
  });
}

export async function collectGameItem(kind) {
  const connection = await connectFirebase();
  if (!connection?.uid) throw new Error("Debes iniciar sesión para guardar tu progreso.");
  const { firestoreSdk, database, uid } = connection;
  const playerRef = firestoreSdk.doc(database, "players", uid);
  const publicProfileRef = firestoreSdk.doc(database, "publicProfiles", uid);
  const fallbackName = defaultPlayerName(connection);

  return firestoreSdk.runTransaction(database, async (transaction) => {
    const snapshot = await transaction.get(playerRef);
    if (!snapshot.exists()) {
      const error = new Error("No se encontró el perfil de jugador en Firestore.");
      error.code = "player/not-found";
      throw error;
    }
    const player = normalizePlayer(uid, snapshot.data(), null, fallbackName);
    const result = applyCollection(player, kind);
    const updatedPlayer = normalizePlayer(uid, result.player, null, fallbackName);
    transaction.set(playerRef, {
      ...updatedPlayer,
      updatedAt: firestoreSdk.serverTimestamp()
    });
    writePublicProfile(transaction, publicProfileRef, updatedPlayer, firestoreSdk);
    return { ...result, player: updatedPlayer };
  });
}

function createShopError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

export async function purchaseShopItem(itemId) {
  const item = getShopItem(itemId);
  if (!item) throw createShopError("shop/invalid-item", "Ese artículo no está disponible.");
  const connection = await connectFirebase();
  if (!connection?.uid) throw new Error("Debes iniciar sesión para comprar en la tienda.");
  const { firestoreSdk, database, uid } = connection;
  const playerRef = firestoreSdk.doc(database, "players", uid);
  const fallbackName = defaultPlayerName(connection);

  return firestoreSdk.runTransaction(database, async (transaction) => {
    const snapshot = await transaction.get(playerRef);
    if (!snapshot.exists()) throw createShopError("player/not-found", "No se encontró tu perfil en Firestore.");
    const player = normalizePlayer(uid, snapshot.data(), null, fallbackName);
    const balance = BigInt(player.money);
    if (balance < BigInt(item.price)) {
      throw createShopError("shop/insufficient-funds", "No tienes suficientes monedas para esta compra.");
    }

    const updatedPlayer = { ...player, money: (balance - BigInt(item.price)).toString() };
    if (item.type === "cosmetic") {
      if (player.cosmetics.includes(item.id)) {
        throw createShopError("shop/already-owned", "Ya tienes este cosmético.");
      }
      updatedPlayer.cosmetics = [...player.cosmetics, item.id];
      updatedPlayer.activeCosmetic = item.id;
    } else if (item.type === "healing") {
      if (player.health >= GAME.maxHealth) {
        throw createShopError("shop/health-full", "Ya tienes toda la vida.");
      }
      updatedPlayer.health = Math.min(GAME.maxHealth, player.health + 25);
    } else if (item.type === "shield") {
      if (player.shieldCharges >= MAX_SHIELD_CHARGES) {
        throw createShopError("shop/shields-full", "Ya tienes el máximo de escudos.");
      }
      updatedPlayer.shieldCharges += 1;
    } else {
      throw createShopError("shop/invalid-item", "Ese artículo no está disponible.");
    }

    transaction.set(playerRef, {
      ...updatedPlayer,
      updatedAt: firestoreSdk.serverTimestamp()
    });
    return { player: updatedPlayer, item };
  });
}

export async function setActiveCosmetic(cosmeticId) {
  if (cosmeticId !== "classic" && !isCosmeticId(cosmeticId)) {
    throw createShopError("shop/invalid-cosmetic", "Ese diseño no está disponible.");
  }
  const connection = await connectFirebase();
  if (!connection?.uid) throw new Error("Debes iniciar sesión para cambiar el diseño.");
  const { firestoreSdk, database, uid } = connection;
  const playerRef = firestoreSdk.doc(database, "players", uid);
  const fallbackName = defaultPlayerName(connection);

  return firestoreSdk.runTransaction(database, async (transaction) => {
    const snapshot = await transaction.get(playerRef);
    if (!snapshot.exists()) throw createShopError("player/not-found", "No se encontró tu perfil en Firestore.");
    const player = normalizePlayer(uid, snapshot.data(), null, fallbackName);
    if (cosmeticId !== "classic" && !player.cosmetics.includes(cosmeticId)) {
      throw createShopError("shop/cosmetic-not-owned", "Debes comprar este diseño antes de equiparlo.");
    }
    const updatedPlayer = { ...player, activeCosmetic: cosmeticId };
    transaction.set(playerRef, {
      ...updatedPlayer,
      updatedAt: firestoreSdk.serverTimestamp()
    });
    return updatedPlayer;
  });
}

function publicPlayer(uid, data) {
  return {
    id: uid,
    name: normalizePlayerName(data?.name),
    description: typeof data?.description === "string" ? data.description.trim().slice(0, 280) : "",
    stars: normalizeCount(data?.stars),
    round: Number.isSafeInteger(data?.round) && data.round >= 1 ? data.round : 1,
    collectionCount: Number.isSafeInteger(data?.collectionCount)
      ? Math.min(5, Math.max(0, data.collectionCount))
      : 0
  };
}

export async function searchPlayers(prefix) {
  const connection = await connectFirebase();
  if (!connection?.uid) throw new Error("Debes iniciar sesión para buscar jugadores.");
  const searchName = typeof prefix === "string" ? prefix.trim().toLowerCase() : "";
  if (searchName.length < 2) return [];

  const { firestoreSdk, database, uid } = connection;
  const playersQuery = firestoreSdk.query(
    firestoreSdk.collection(database, "publicProfiles"),
    firestoreSdk.orderBy("searchName"),
    firestoreSdk.startAt(searchName),
    firestoreSdk.endAt(`${searchName}\uf8ff`),
    firestoreSdk.limit(21)
  );
  const snapshot = await firestoreSdk.getDocs(playersQuery);
  return snapshot.docs
    .filter((entry) => entry.id !== uid)
    .slice(0, 20)
    .map((entry) => publicPlayer(entry.id, entry.data()));
}

export async function loadPlayerProfile(playerId) {
  const connection = await connectFirebase();
  if (!connection?.uid) throw new Error("Debes iniciar sesión para ver perfiles.");
  if (typeof playerId !== "string" || !playerId.trim()) {
    throw new Error("No se encontró el identificador del jugador.");
  }
  const snapshot = await connection.firestoreSdk.getDoc(
    connection.firestoreSdk.doc(connection.database, "publicProfiles", playerId)
  );
  return snapshot.exists() ? publicPlayer(snapshot.id, snapshot.data()) : null;
}

export async function updateOwnProfile(name, description) {
  const requestedName = requestedPlayerName(name);
  const cleanDescription = typeof description === "string" ? description.trim() : null;
  if (!requestedName) throw new Error("El nombre de jugador es obligatorio.");
  if (cleanDescription === null || cleanDescription.length > 280) {
    throw new Error("La descripción debe tener como máximo 280 caracteres.");
  }

  const connection = await connectFirebase();
  if (!connection?.uid) throw new Error("Debes iniciar sesión para editar tu perfil.");
  const { firestoreSdk, database, uid } = connection;
  const playerRef = firestoreSdk.doc(database, "players", uid);
  const publicProfileRef = firestoreSdk.doc(database, "publicProfiles", uid);
  const fallbackName = defaultPlayerName(connection);

  return firestoreSdk.runTransaction(database, async (transaction) => {
    const snapshot = await transaction.get(playerRef);
    if (!snapshot.exists()) throw new Error("No se encontró tu perfil en Firestore.");
    const player = normalizePlayer(uid, snapshot.data(), requestedName, fallbackName);
    const updatedPlayer = {
      ...player,
      searchName: requestedName.toLowerCase(),
      description: cleanDescription
    };
    transaction.set(playerRef, {
      ...updatedPlayer,
      updatedAt: firestoreSdk.serverTimestamp()
    });
    writePublicProfile(transaction, publicProfileRef, updatedPlayer, firestoreSdk);
    return updatedPlayer;
  });
}

function friendshipDocumentId(firstUid, secondUid) {
  return [firstUid, secondUid].sort().join("__");
}

function mapFriendship(snapshot) {
  const data = snapshot.data();
  return {
    id: snapshot.id,
    senderUid: data.senderUid,
    recipientUid: data.recipientUid,
    status: data.status,
    createdAt: data.createdAt || null,
    updatedAt: data.updatedAt || null
  };
}

export async function loadFriendships() {
  const connection = await connectFirebase();
  if (!connection?.uid) throw new Error("Debes iniciar sesión para ver tus amigos.");
  const { firestoreSdk, database, uid } = connection;
  const collectionRef = firestoreSdk.collection(database, "friendships");
  const [sentSnapshot, receivedSnapshot] = await Promise.all([
    firestoreSdk.getDocs(firestoreSdk.query(
      collectionRef,
      firestoreSdk.where("senderUid", "==", uid),
      firestoreSdk.limit(50)
    )),
    firestoreSdk.getDocs(firestoreSdk.query(
      collectionRef,
      firestoreSdk.where("recipientUid", "==", uid),
      firestoreSdk.limit(50)
    ))
  ]);
  const friendships = new Map();
  for (const entry of [...sentSnapshot.docs, ...receivedSnapshot.docs]) {
    friendships.set(entry.id, mapFriendship(entry));
  }
  return [...friendships.values()];
}

export async function loadFriendship(otherUid) {
  const connection = await connectFirebase();
  if (!connection?.uid) throw new Error("Debes iniciar sesión para consultar amistades.");
  if (typeof otherUid !== "string" || !otherUid || otherUid === connection.uid) return null;
  const snapshot = await connection.firestoreSdk.getDoc(
    connection.firestoreSdk.doc(
      connection.database,
      "friendships",
      friendshipDocumentId(connection.uid, otherUid)
    )
  );
  return snapshot.exists() ? mapFriendship(snapshot) : null;
}

export async function sendFriendRequest(recipientUid) {
  const connection = await connectFirebase();
  if (!connection?.uid) throw new Error("Debes iniciar sesión para agregar amigos.");
  if (typeof recipientUid !== "string" || !recipientUid || recipientUid === connection.uid) {
    throw new Error("No puedes enviarte una solicitud a ti mismo.");
  }

  const { firestoreSdk, database, uid } = connection;
  const playerRef = firestoreSdk.doc(database, "publicProfiles", recipientUid);
  const friendshipRef = firestoreSdk.doc(
    database,
    "friendships",
    friendshipDocumentId(uid, recipientUid)
  );
  return firestoreSdk.runTransaction(database, async (transaction) => {
    const [playerSnapshot, friendshipSnapshot] = await Promise.all([
      transaction.get(playerRef),
      transaction.get(friendshipRef)
    ]);
    if (!playerSnapshot.exists()) throw new Error("No se encontró ese jugador.");
    if (friendshipSnapshot.exists()) {
      throw new Error("Ya existe una amistad o solicitud entre ustedes.");
    }

    const friendship = {
      memberUids: [uid, recipientUid].sort(),
      senderUid: uid,
      recipientUid,
      status: "pending",
      createdAt: firestoreSdk.serverTimestamp(),
      updatedAt: firestoreSdk.serverTimestamp()
    };
    transaction.set(friendshipRef, friendship);
    return { id: friendshipRef.id, ...friendship };
  });
}

export async function acceptFriendRequest(friendshipId) {
  const connection = await connectFirebase();
  if (!connection?.uid) throw new Error("Debes iniciar sesión para aceptar solicitudes.");
  const { firestoreSdk, database, uid } = connection;
  const friendshipRef = firestoreSdk.doc(database, "friendships", friendshipId);
  return firestoreSdk.runTransaction(database, async (transaction) => {
    const snapshot = await transaction.get(friendshipRef);
    if (!snapshot.exists()) throw new Error("La solicitud ya no existe.");
    const friendship = mapFriendship(snapshot);
    if (friendship.recipientUid !== uid || friendship.status !== "pending") {
      throw new Error("Solo el destinatario puede aceptar una solicitud pendiente.");
    }
    transaction.update(friendshipRef, {
      status: "accepted",
      updatedAt: firestoreSdk.serverTimestamp()
    });
    return { ...friendship, status: "accepted" };
  });
}

export async function removeFriendship(friendshipId) {
  const connection = await connectFirebase();
  if (!connection?.uid) throw new Error("Debes iniciar sesión para gestionar amistades.");
  const { firestoreSdk, database, uid } = connection;
  const friendshipRef = firestoreSdk.doc(database, "friendships", friendshipId);
  return firestoreSdk.runTransaction(database, async (transaction) => {
    const snapshot = await transaction.get(friendshipRef);
    if (!snapshot.exists()) return false;
    const friendship = mapFriendship(snapshot);
    if (friendship.senderUid !== uid && friendship.recipientUid !== uid) {
      throw new Error("No tienes permiso para modificar esta solicitud.");
    }
    transaction.delete(friendshipRef);
    return true;
  });
}

export async function submitSupportRequest(message) {
  const connection = await connectFirebase();
  if (!connection?.uid) {
    throw new Error("Debes iniciar sesión para contactar con soporte.");
  }
  if (typeof message !== "string" || message.trim().length < 5 || message.trim().length > 1500) {
    throw new Error("Describe tu solicitud con entre 5 y 1500 caracteres.");
  }

  const request = await connection.firestoreSdk.addDoc(
    connection.firestoreSdk.collection(connection.database, "supportRequests"),
    {
      ownerId: connection.uid,
      message: message.trim(),
      status: "open",
      createdAt: connection.firestoreSdk.serverTimestamp()
    }
  );
  return request.id;
}

export async function loadSupportRequests() {
  const connection = await connectFirebase();
  if (!connection?.uid) throw new Error("Debes iniciar sesión para consultar soporte.");
  const reference = connection.firestoreSdk.collection(connection.database, "supportRequests");
  const snapshot = await connection.firestoreSdk.getDocs(connection.firestoreSdk.query(
    reference,
    connection.firestoreSdk.orderBy("createdAt", "desc"),
    connection.firestoreSdk.limit(50)
  ));
  return snapshot.docs.map((entry) => ({ id: entry.id, ...entry.data() }));
}

export async function updateSupportRequest(id, status, response) {
  const connection = await connectFirebase();
  if (!connection?.uid) throw new Error("Debes iniciar sesión para responder solicitudes.");
  await connection.firestoreSdk.updateDoc(
    connection.firestoreSdk.doc(connection.database, "supportRequests", id),
    {
      status,
      assignedTo: connection.uid,
      response: response.trim().slice(0, 2000),
      updatedAt: connection.firestoreSdk.serverTimestamp()
    }
  );
}

export async function submitPlayerReport(targetUid, reason) {
  const connection = await connectFirebase();
  if (!connection?.uid) throw new Error("Debes iniciar sesión para reportar una cuenta.");
  const message = reason.trim();
  if (!targetUid || targetUid === connection.uid || message.length < 5 || message.length > 1000) {
    throw new Error("El reporte debe tener un motivo de 5 a 1000 caracteres y dirigirse a otro jugador.");
  }
  const report = await connection.firestoreSdk.addDoc(
    connection.firestoreSdk.collection(connection.database, "playerReports"),
    {
      reporterUid: connection.uid,
      targetUid,
      reason: message,
      status: "open",
      createdAt: connection.firestoreSdk.serverTimestamp()
    }
  );
  return report.id;
}

export async function loadPlayerReports() {
  const connection = await connectFirebase();
  if (!connection?.uid) throw new Error("Debes iniciar sesión para consultar reportes.");
  const reference = connection.firestoreSdk.collection(connection.database, "playerReports");
  const snapshot = await connection.firestoreSdk.getDocs(connection.firestoreSdk.query(
    reference,
    connection.firestoreSdk.orderBy("createdAt", "desc"),
    connection.firestoreSdk.limit(50)
  ));
  return snapshot.docs.map((entry) => ({ id: entry.id, ...entry.data() }));
}

export async function updatePlayerReport(id, status, resolution) {
  const connection = await connectFirebase();
  if (!connection?.uid) throw new Error("Debes iniciar sesión para actualizar reportes.");
  await connection.firestoreSdk.updateDoc(
    connection.firestoreSdk.doc(connection.database, "playerReports", id),
    { status, resolution: resolution.trim().slice(0, 1000) }
  );
}

export async function loadRoleAuditLogs() {
  const connection = await connectFirebase();
  if (!connection?.uid) throw new Error("Debes iniciar sesión para consultar la auditoría.");
  const reference = connection.firestoreSdk.collection(connection.database, "roleAuditLogs");
  const snapshot = await connection.firestoreSdk.getDocs(connection.firestoreSdk.query(
    reference,
    connection.firestoreSdk.orderBy("createdAt", "desc"),
    connection.firestoreSdk.limit(50)
  ));
  return snapshot.docs.map((entry) => ({ id: entry.id, ...entry.data() }));
}

export async function getCurrentAppRole() {
  const connection = await connectFirebase();
  if (!connection?.auth.currentUser) return "player";
  const token = await connection.auth.currentUser.getIdTokenResult();
  return typeof token.claims.appRole === "string" ? token.claims.appRole : "player";
}

function mapLeaderboardSnapshot(snapshot) {
  return snapshot.docs.map((entry) => {
    const data = entry.data();
    return {
      id: entry.id,
      name: data.name,
      stars: data.stars ?? 0
    };
  });
}

export async function subscribeRemoteLeaderboard(onUpdate, onError) {
  const connection = await connectFirebase();
  if (!connection?.uid) {
    throw new Error("Debes iniciar sesión para ver la clasificación global.");
  }
  const players = connection.firestoreSdk.collection(connection.database, "publicProfiles");
  return connection.firestoreSdk.onSnapshot(players, (snapshot) => {
    onUpdate(mapLeaderboardSnapshot(snapshot));
  }, onError);
}

export async function loadRemoteLeaderboard() {
  const connection = await connectFirebase();
  if (!connection?.uid) return null;
  const snapshot = await connection.firestoreSdk.getDocs(
    connection.firestoreSdk.collection(connection.database, "publicProfiles")
  );
  return mapLeaderboardSnapshot(snapshot);
}

export async function signOutAccount() {
  try {
    const connection = await getFirebaseConnection();
    if (connection) {
      await connection.authSdk.signOut(connection.auth);
    }
  } finally {
    clearCurrentPlayer();
  }
}

export async function deleteAccount(password) {
  const connection = await connectFirebase();
  const user = connection?.auth.currentUser;
  if (!user || !user.email) {
    throw new Error("No hay una cuenta de correo activa para eliminar.");
  }

  const credential = connection.authSdk.EmailAuthProvider.credential(user.email, password);
  await connection.authSdk.reauthenticateWithCredential(user, credential);
  const { firestoreSdk, database, uid } = connection;
  const [
    playerSnapshot,
    publicProfileSnapshot,
    sessionSnapshot,
    legacyPlayers,
    supportRequests,
    playerReports,
    sentFriendships,
    receivedFriendships
  ] = await Promise.all([
    firestoreSdk.getDoc(firestoreSdk.doc(database, "players", uid)),
    firestoreSdk.getDoc(firestoreSdk.doc(database, "publicProfiles", uid)),
    firestoreSdk.getDoc(firestoreSdk.doc(database, "gameSessions", uid)),
    firestoreSdk.getDocs(firestoreSdk.query(
      firestoreSdk.collection(database, "players"),
      firestoreSdk.where("ownerId", "==", uid)
    )),
    firestoreSdk.getDocs(firestoreSdk.query(
      firestoreSdk.collection(database, "supportRequests"),
      firestoreSdk.where("ownerId", "==", uid)
    )),
    firestoreSdk.getDocs(firestoreSdk.query(
      firestoreSdk.collection(database, "playerReports"),
      firestoreSdk.where("reporterUid", "==", uid)
    )),
    firestoreSdk.getDocs(firestoreSdk.query(
      firestoreSdk.collection(database, "friendships"),
      firestoreSdk.where("senderUid", "==", uid)
    )),
    firestoreSdk.getDocs(firestoreSdk.query(
      firestoreSdk.collection(database, "friendships"),
      firestoreSdk.where("recipientUid", "==", uid)
    ))
  ]);
  const references = new Map();
  if (playerSnapshot.exists()) references.set(playerSnapshot.ref.path, playerSnapshot.ref);
  if (publicProfileSnapshot.exists()) references.set(publicProfileSnapshot.ref.path, publicProfileSnapshot.ref);
  if (sessionSnapshot.exists()) references.set(sessionSnapshot.ref.path, sessionSnapshot.ref);
  for (const snapshot of [
    legacyPlayers,
    supportRequests,
    playerReports,
    sentFriendships,
    receivedFriendships
  ]) {
    for (const entry of snapshot.docs) references.set(entry.ref.path, entry.ref);
  }
  const documents = [...references.values()];
  for (let offset = 0; offset < documents.length; offset += 450) {
    const batch = firestoreSdk.writeBatch(database);
    for (const reference of documents.slice(offset, offset + 450)) batch.delete(reference);
    await batch.commit();
  }

  try {
    await connection.authSdk.deleteUser(user);
  } catch (error) {
    if (documents.length > 0) {
      const partialError = new Error(
        "Se borraron los datos de Firestore, pero Firebase Authentication no pudo eliminar la cuenta. Inicia sesión y vuelve a intentarlo."
      );
      partialError.code = "account/firestore-deleted-auth-failed";
      partialError.cause = error;
      throw partialError;
    }
    throw error;
  }
  clearCurrentPlayer();
}
