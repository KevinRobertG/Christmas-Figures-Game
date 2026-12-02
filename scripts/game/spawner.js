import { createFallingItem } from "./falling-item.js";
import { chooseSpawnKind } from "./game-rules.js";

export function spawnFallingItem(container, onCollect, round) {
  const kind = chooseSpawnKind(Math.random());
  return createFallingItem(container, kind, onCollect, round);
}
