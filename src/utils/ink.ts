/**
 * A player's colour as readable text. The palette is made for fills: as small text, navy on the night atlas has a
 * contrast of 1.7. Mixing in the ink of the current theme keeps the hue and passes 4.5 in both.
 */
export const playerInk = (color: string): string => `color-mix(in srgb, ${color} 42%, var(--atlas-ink))`;
