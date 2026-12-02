const PLAYER_NAME_PATTERN = /^[\p{L}\p{M}0-9 ]{2,18}$/u;

export function getAccountFormError({ name, email, emailIsValid, password, mode }) {
  if (!email || !emailIsValid) {
    return { message: "Escribe un correo electrónico válido.", field: "email" };
  }
  if (name && !PLAYER_NAME_PATTERN.test(name)) {
    return {
      message: "Escribe un nombre de 2 a 18 caracteres usando letras, números o espacios.",
      field: "username"
    };
  }
  if (mode === "register" && password.length < 6) {
    return {
      message: "Para crear una cuenta, la contraseña debe tener al menos 6 caracteres.",
      field: "password"
    };
  }
  return null;
}
