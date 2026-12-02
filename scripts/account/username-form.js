import { authenticateAccount, loadAccountPlayer } from "../firebase/firebase.js";
import { savePlayer } from "../core/player.js";
import { markWelcomeSeen } from "../core/storage.js";
import { goToGame } from "../core/navigation.js";
import { getAccountFormError } from "./account-validation.js";
import { getFirebaseErrorMessage } from "../firebase/firebase-diagnostics.js";

export function setupUsernameForm() {
  const form = document.getElementById("username-form");
  const nameInput = document.getElementById("username");
  const emailInput = document.getElementById("email");
  const passwordInput = document.getElementById("password");
  const error = document.getElementById("form-error");
  const submit = form.querySelector('button[type="submit"]');
  const register = document.getElementById("register-button");

  async function authenticate(mode) {
    const name = nameInput.value.trim().replace(/\s+/g, " ");
    const email = emailInput.value.trim().toLocaleLowerCase();
    const validationError = getAccountFormError({
      name,
      email,
      emailIsValid: emailInput.validity.valid,
      password: passwordInput.value,
      mode
    });
    if (validationError) {
      error.textContent = validationError.message;
      error.hidden = false;
      document.getElementById(validationError.field).focus();
      return;
    }

    submit.disabled = true;
    register.disabled = true;
    submit.querySelector("span").textContent = mode === "register" ? "Creando cuenta…" : "Iniciando sesión…";
    error.hidden = true;
    let authenticated = false;
    try {
      const { uid } = await authenticateAccount(email, passwordInput.value, mode);
      authenticated = true;
      const player = await loadAccountPlayer(name);
      savePlayer({ ...player, id: uid });
      markWelcomeSeen();
      goToGame();
    } catch (authError) {
      console.error(
        authenticated ? "Firebase autenticó la cuenta, pero no cargó su perfil." : "Firebase no pudo autenticar la cuenta.",
        authError
      );
      const message = getFirebaseErrorMessage(
        authError,
        "No se pudo cargar el perfil desde Firestore. Inténtalo de nuevo más tarde."
      );
      error.textContent = authenticated
        ? `La cuenta se autenticó, pero no se pudo cargar ni guardar el perfil: ${message} Si acabas de registrarte, la cuenta ya existe; vuelve con “Iniciar sesión” cuando se resuelva.`
        : message;
      error.hidden = false;
    } finally {
      submit.disabled = false;
      register.disabled = false;
      submit.querySelector("span").textContent = "Iniciar sesión";
    }
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    void authenticate("login");
  });
  register.addEventListener("click", () => void authenticate("register"));
}
