export function acceptsConfigRevision(current: number | undefined, incoming: number): boolean {
  return current === undefined || incoming >= current;
}
