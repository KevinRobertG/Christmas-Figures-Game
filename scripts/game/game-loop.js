import { GAME } from "../core/config.js";
import { spawnFallingItem } from "./spawner.js";

export function createGameLoop(container, onCollect, getRound, onSpawnError = () => {}) {
  let timeoutId = null;
  let running = false;
  let spawnPending = false;
  let lastErrorAt = 0;

  function tick() {
    if (!running || spawnPending) return;
    spawnPending = true;
    try {
      if (container.childElementCount < GAME.maxFallingItems) {
        spawnFallingItem(container, onCollect, getRound());
      }
    } catch (error) {
      if (Date.now() - lastErrorAt >= 6000) {
        lastErrorAt = Date.now();
        onSpawnError(error);
      }
    } finally {
      spawnPending = false;
      if (running) timeoutId = window.setTimeout(tick, GAME.spawnInterval);
    }
  }

  return {
    start() {
      if (running) return;
      running = true;
      if (!spawnPending) void tick();
    },
    pause() {
      running = false;
      if (timeoutId !== null) {
        window.clearTimeout(timeoutId);
        timeoutId = null;
      }
    }
  };
}
