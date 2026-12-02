export function addRevealSparkle(stage, x, y, image) {
  const sparkle = document.createElement("img");
  sparkle.src = image;
  sparkle.alt = "";
  sparkle.className = "reveal-pop";
  sparkle.style.left = `${x}px`;
  sparkle.style.top = `${y}px`;
  stage.append(sparkle);
  window.setTimeout(() => sparkle.remove(), 750);
}

export function updateHealthDisplay(health, maximum) {
  const value = document.getElementById("health-value");
  const bar = document.getElementById("health-bar");
  const percent = (health / maximum) * 100;
  value.textContent = `${health} / ${maximum}`;
  bar.style.width = `${percent}%`;
  bar.style.background = health <= 40
    ? "linear-gradient(90deg, #a94c4c, #d88672)"
    : "linear-gradient(90deg, #bc6a5e, #d89c75)";
}
