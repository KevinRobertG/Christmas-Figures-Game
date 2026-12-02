const FIREBASE_ERROR_MESSAGES = Object.freeze({
  "auth/email-already-in-use": "Ese correo ya tiene una cuenta. Inicia sesión con ella.",
  "auth/invalid-email": "Escribe un correo electrónico válido.",
  "auth/invalid-credential": "El correo o la contraseña no son correctos.",
  "auth/user-not-found": "No encontramos una cuenta con ese correo. Revisa el correo o crea una cuenta.",
  "auth/wrong-password": "La contraseña no es correcta. Inténtalo de nuevo.",
  "auth/requires-recent-login": "Vuelve a confirmar tu contraseña para completar esta acción.",
  "auth/user-disabled": "Esta cuenta está desactivada. Contacta con soporte.",
  "auth/weak-password": "La contraseña debe tener al menos 6 caracteres.",
  "auth/operation-not-allowed": "Firebase aún no tiene habilitado el acceso con correo y contraseña.",
  "auth/network-request-failed": "No hay conexión. Revisa tu internet e inténtalo de nuevo.",
  "auth/too-many-requests": "Firebase bloqueó temporalmente los intentos. Espera un momento e inténtalo de nuevo.",
  "auth/unauthorized-domain": "Este sitio no está autorizado en Firebase. Añade su dominio en Authentication → Settings → Authorized domains.",
  "auth/invalid-api-key": "La apiKey de Firebase no es válida. Revisa la configuración web del proyecto.",
  "account/firestore-deleted-auth-failed": "Se borraron los datos del juego, pero no la cuenta de Firebase. Inicia sesión y vuelve a intentar eliminarla.",
  "player/invalid-name": "El nombre debe tener entre 2 y 18 caracteres válidos.",
  "player/not-found": "No se encontró tu perfil en Firestore. Vuelve a iniciar sesión.",
  "shop/invalid-item": "Ese artículo ya no está disponible.",
  "shop/invalid-cosmetic": "Ese diseño no está disponible.",
  "shop/insufficient-funds": "No tienes suficientes monedas para esta compra.",
  "shop/already-owned": "Ya tienes este cosmético.",
  "shop/health-full": "Ya tienes toda la vida.",
  "shop/shields-full": "Ya tienes el máximo de escudos.",
  "shop/cosmetic-not-owned": "Debes comprar este diseño antes de equiparlo.",
  "permission-denied": "Firestore bloqueó esta operación. Publica las reglas actuales de firestore.rules y confirma que ambos jugadores sean amigos aceptados.",
  "failed-precondition": "Esta consulta necesita un índice de Firestore. Revisa que el índice correspondiente esté habilitado en Firestore → Indexes.",
  "unavailable": "Firebase no está disponible. Revisa tu conexión e inténtalo de nuevo.",
  "deadline-exceeded": "Firebase tardó demasiado en responder. Revisa tu conexión e inténtalo de nuevo."
});

export function getFirebaseErrorMessage(error, fallback = "No se pudo completar el acceso. Inténtalo de nuevo.") {
  if (FIREBASE_ERROR_MESSAGES[error?.code]) return FIREBASE_ERROR_MESSAGES[error.code];
  if (error?.code) {
    return `Firebase respondió con ${error.code}. Revisa la configuración de Authentication y Firestore.`;
  }
  if (error instanceof TypeError) {
    return "No se pudo cargar Firebase. Revisa tu conexión y abre el juego desde un servidor HTTP.";
  }
  return fallback;
}
