export function clamp(value, minimum, maximum) {
  return Math.min(maximum, Math.max(minimum, value));
}

export function createId() {
  if (globalThis.crypto && typeof globalThis.crypto.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }
  return `player-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function normalizeName(value) {
  return value.trim().replace(/\s+/g, " ");
}

function toBigIntCount(value) {
  if (typeof value === "bigint") return value;
  if (typeof value === "number" && Number.isFinite(value) && Number.isInteger(value)) {
    return BigInt(value);
  }
  if (typeof value === "string" && /^-?\d+$/.test(value)) {
    return BigInt(value);
  }
  return 0n;
}

export function compareCounts(left, right) {
  const leftCount = toBigIntCount(left);
  const rightCount = toBigIntCount(right);
  return leftCount < rightCount ? -1 : leftCount > rightCount ? 1 : 0;
}

export function formatNumber(value) {
  const count = toBigIntCount(value);
  const absolute = count < 0n ? -count : count;
  const formatter = new Intl.NumberFormat("es");
  if (absolute < 1000n) return formatter.format(count);

  const suffixes = ["", "K", "M", "B", "T", "Qa", "Qi", "Sx", "Sp", "Oc", "No", "Dc"];
  const requestedTier = Math.floor((absolute.toString().length - 1) / 3);
  const tier = Math.min(requestedTier, suffixes.length - 1);
  const divisor = 1000n ** BigInt(tier);
  const whole = absolute / divisor;
  const tenth = (absolute % divisor) * 10n / divisor;
  const decimalSeparator = formatter.formatToParts(1.1).find((part) => part.type === "decimal").value;
  const decimal = whole < 100n && tenth > 0n ? `${decimalSeparator}${tenth}` : "";
  const sign = count < 0n ? "-" : "";
  const overflow = requestedTier >= suffixes.length ? "+" : "";
  return `${sign}${formatter.format(whole)}${decimal}${suffixes[tier]}${overflow}`;
}
