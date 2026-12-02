export function setPaused(paused, onPause, onResume) {
  const curtain = document.getElementById("pause-curtain");
  const button = document.getElementById("pause-button");
  curtain.hidden = !paused;
  button.querySelector("span").textContent = paused ? "Continuar" : "Pausar";
  button.setAttribute("aria-label", paused ? "Continuar partida" : "Pausar partida");
  if (paused) onPause();
  else onResume();
}
