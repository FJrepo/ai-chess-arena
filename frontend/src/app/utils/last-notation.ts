// List snapshots contain the game's plain numbered movetext but omit individual move rows.
export function lastNotation(pgn: string | null): string | null {
  const last = pgn
    ?.trim()
    .replace(/(?:^|\s)(?:1-0|0-1|1\/2-1\/2|\*)$/, '')
    .trimEnd()
    .match(/(?:^|\s)(\d+)\.\s+(\S+)(?:\s+(\S+))?$/);
  if (!last) return null;
  return last[3] ? last[1] + '…' + last[3] : last[1] + '. ' + last[2];
}
