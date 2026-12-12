/**
 * Where to draw the energy dots on a tentacle, as distances from its start.
 *
 * Exactly `Math.round(energy)` dots, one per point of energy, spread evenly over the
 * length. `travel` slides them along: a dot that slides past the end comes back in at the
 * start, so the count never changes while energy flows. Pure maths, no canvas, so it can be
 * tested like the viewport.
 */
export function dotPositions(length: number, travel: number, energy: number): number[] {
  const count = Math.round(energy);
  if (count <= 0 || length <= 0) return [];
  const spacing = length / count;
  // `%` in JavaScript keeps the sign (-3 % 20 is -3), so add one spacing and take it again.
  const phase = ((travel % spacing) + spacing) % spacing;
  return Array.from({ length: count }, (_, k) => phase + k * spacing);
}
