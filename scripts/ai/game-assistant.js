const GENERAL_TIPS = Object.freeze([
  "Los regalos normales pueden esconder figuras secretas o divinas; los nevados guardan premios especiales.",
  "Toca los regalos antes de que lleguen al suelo para descubrir su sorpresa.",
  "Las estrellas y monedas que ganes se guardan automáticamente en tu cuenta."
]);

export function getGameAssistantTip(player, event = null) {
  if (player.health <= 35) {
    return {
      title: "Cuida tus corazones",
      message: "Te queda poca vida. Evita al Grinch y al elfo para terminar la ronda."
    };
  }
  if (player.round >= 6) {
    return {
      title: "Ritmo de ronda avanzado",
      message: "Los regalos caen más rápido desde esta ronda. Mantén la vista en la zona de juego."
    };
  }
  if (event === "diamond") {
    return {
      title: "Consejo inteligente",
      message: "La estrella de diamante suma 300 monedas y no cambia tu salud."
    };
  }
  if (event === "shield") {
    return {
      title: "Escudo listo",
      message: `El escudo bloqueó el golpe. Te quedan ${player.shieldCharges} escudo(s) para esta partida.`
    };
  }

  const index = Math.abs(player.round + player.stars.toString().length) % GENERAL_TIPS.length;
  return { title: "Consejo inteligente", message: GENERAL_TIPS[index] };
}
