import { Game } from '../models/tournament.model';

/** One side of a game: the bracket participant id when known, otherwise just the name. */
export interface Participant {
  /** Null for a side without a participant; undefined in data from older backends. */
  id: string | null | undefined;
  name: string | null;
}

const BYE_PLAYER_NAME = 'BYE';

export function whiteOf(game: Game): Participant {
  return { id: game.whiteParticipantId, name: game.whitePlayerName };
}

export function blackOf(game: Game): Participant {
  return { id: game.blackParticipantId, name: game.blackPlayerName };
}

/**
 * Same participant: by id when both carry one, so two participants with the same name are never
 * mixed up. Names are only compared when an id is missing (older backends) or neither side has a
 * participant; a side without a participant never matches one with a participant.
 */
export function sameParticipant(a: Participant | null, b: Participant | null): boolean {
  if (!a || !b) return false;
  if (a.id && b.id) return a.id === b.id;
  const idsMissing = a.id === undefined || b.id === undefined || (!a.id && !b.id);
  return idsMissing && !!a.name && a.name === b.name;
}

/**
 * A side without a participant. As in the backend, the name is only a fallback when there is no
 * participant id: a real participant named "BYE" still plays.
 */
export function isEmptySide(side: Participant): boolean {
  if (side.id) return false;
  return !side.name || !side.name.trim() || side.name === BYE_PLAYER_NAME;
}

function gameWinner(game: Game): Participant | null {
  switch (game.result) {
    case 'WHITE_WINS':
    case 'BLACK_FORFEIT':
      return whiteOf(game);
    case 'BLACK_WINS':
    case 'WHITE_FORFEIT':
      return blackOf(game);
    default:
      return null;
  }
}

export function isByeGame(game: Game): boolean {
  return isFinished(game) && (isEmptySide(whiteOf(game)) || isEmptySide(blackOf(game)));
}

export function isFinished(game: Game): boolean {
  return game.status === 'COMPLETED' || game.status === 'FORFEIT';
}

/** Wins follow the participants across colour swaps. Sudden death decides advancement separately. */
export function seriesScore(orderedGames: Game[], currentGame: Game, bestOf: number) {
  const white = whiteOf(currentGame);
  const black = blackOf(currentGame);
  let whiteWins = 0;
  let blackWins = 0;
  let tiebreakWinner: Participant | null = null;
  for (const game of orderedGames) {
    const winner = gameWinner(game);
    if (!winner) continue;
    if (game.seriesGameNumber > bestOf) {
      tiebreakWinner ??= winner;
    } else if (sameParticipant(winner, white)) {
      whiteWins += 1;
    } else if (sameParticipant(winner, black)) {
      blackWins += 1;
    }
  }

  return { whiteWins, blackWins, tiebreakWinner };
}

/** The score entering this game, even when viewing a game after the series is over. */
export function seriesLead(game: Game, games: Game[]): string | null {
  if (!game.seriesId || game.seriesBestOf <= 1 || game.seriesGameNumber <= 1) return null;
  const prior = games.filter(
    (g) =>
      g.seriesId === game.seriesId && g.seriesGameNumber < game.seriesGameNumber && isFinished(g),
  );
  if (prior.length !== game.seriesGameNumber - 1 || sameParticipant(whiteOf(game), blackOf(game)))
    return null;
  const { whiteWins, blackWins } = seriesScore(prior, game, game.seriesBestOf);
  if (whiteWins === blackWins) return `Series tied ${whiteWins}–${blackWins}`;
  const leader = whiteWins > blackWins ? game.whitePlayerName : game.blackPlayerName;
  return leader
    ? `${leader} leads the series ${Math.max(whiteWins, blackWins)}–${Math.min(whiteWins, blackWins)}`
    : null;
}
