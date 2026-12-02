export function chooseWeighted(entries) {
  const total = entries.reduce((sum, entry) => sum + entry.weight, 0);
  let choice = Math.random() * total;
  for (const entry of entries) {
    choice -= entry.weight;
    if (choice < 0) return entry.value;
  }
  return entries[entries.length - 1].value;
}

export function randomBetween(minimum, maximum) {
  return minimum + Math.random() * (maximum - minimum);
}
