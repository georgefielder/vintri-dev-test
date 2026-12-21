/** Same-origin thumbnail path, served by GET /beer-images/:beerId.webp. */
export function beerImageUrl(beerId: number): string {
  return `/beer-images/${beerId}.webp`;
}

/** Returns the beer id for a `12.webp` filename, or null when it is not one. */
export function parseBeerImageFile(file: unknown): number | null {
  if (typeof file !== 'string') return null;
  const match = /^(\d+)\.webp$/.exec(file);
  if (match === null) return null;
  const beerId = Number(match[1]);
  return Number.isSafeInteger(beerId) && beerId > 0 ? beerId : null;
}
