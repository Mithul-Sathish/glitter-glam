// Five points of a crown. All are reachable with one straight swipe in
// either direction, including a quick swipe sampled only at its ends.
export function debutPath(width, height, portrait) {
  const cx = width * (portrait ? 0.5 : 0.66);
  const y = portrait ? Math.min(height * 0.84, height - 68) : height * 0.68;
  const spacing = Math.min(110, (width - cx - 38) / 2);
  const radius = Math.min(38, spacing * 0.49);
  const rise = Math.min(16, radius * 0.45);
  const nodes = [0, 1, -1, 1, 0].map((offset, i) => ({
    x: cx + (i - 2) * spacing, y: y + offset * rise,
  }));
  return { cx, y, radius, nodes };
}

// A debut starts at 9.0. Each star adds two tenths to the average. No
// deductions for pace or missed swipes, and the prize stays the same.
export function debutScores(stars) {
  const score = 90 + 2 * stars;
  const spread = stars > 0 && stars < 5 ? 1 : 0;
  return [score - spread, score + spread, score].map(points => points / 10);
}
