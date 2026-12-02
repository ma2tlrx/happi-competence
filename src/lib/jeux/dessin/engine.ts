/**
 * Communication par dessin : règles et transitions d'une partie. Logique pure : le hasard (`rng`) et
 * l'horloge (`now`, en millisecondes) sont injectés pour des tests déterministes.
 *
 * Joueurs : un animateur (formateur) qui conduit la partie sans jouer, puis 2 à 4 joueurs : à chaque manche,
 * 1 communicant (il voit l'image de référence) et 1 à 3 dessinateurs (ils ne la voient jamais avant la
 * révélation). L'animateur choisit le premier communicant ; ensuite le rôle tourne à chaque manche, dans
 * l'ordre d'arrivée des joueurs.
 *
 * Phases : lobby → assigning → drawing → reveal → (assigning → drawing → reveal)… → game_over.
 * En « assigning », le communicant (qui voit l'image) répartit les couleurs entre les dessinateurs ; le chronomètre
 * ne démarre qu'à sa validation.
 *
 * Ce jeu est un support d'observation et de débriefing : il ne calcule aucun score de ressemblance.
 */
import { fail, ok, type EngineResult } from '../result';
import { IMAGES, colorsOf, imageById, type Difficulty, type DrawImage } from './images';
import { DRAW_COLOR_KEYS, type DrawColor } from './palette';
import { sanitizeClientStats, strokeKpis, type ClientStats, type DrawerKpis, type PlayerKpis } from './stats';
import { sanitizeStrokes, type Stroke } from './strokes';

export type QuestionMode = 'libre' | 'communicant' | 'oui_non';

/** Les trois modes de questions (oral en salle) : ce que chacun a le droit de faire. */
export const QUESTION_MODES: Record<QuestionMode, { label: string; summary: string; communicant: string; drawers: string }> = {
  libre: {
    label: 'Tout le monde peut poser des questions',
    summary: 'Échange libre : le communicant et les dessinateurs se posent des questions à voix haute.',
    communicant: 'Vous pouvez poser des questions aux dessinateurs et répondre aux leurs.',
    drawers: 'Vous pouvez poser des questions au communicant.',
  },
  communicant: {
    label: 'Seul le communicant pose des questions',
    summary: 'Le communicant décrit et vérifie ce qui a été compris ; les dessinateurs ne posent pas de question.',
    communicant: 'Vous pouvez poser des questions aux dessinateurs pour vérifier ce qu’ils ont compris.',
    drawers: 'Vous ne posez pas de question : écoutez et dessinez. Vous pouvez répondre au communicant.',
  },
  oui_non: {
    label: 'Les dessinateurs questionnent, le communicant répond par oui ou non',
    summary: 'Les dessinateurs posent leurs questions ; le communicant ne répond que par « oui » ou « non ».',
    communicant: 'Vous ne pouvez répondre que par « oui » ou « non » aux questions des dessinateurs.',
    drawers: 'Vous pouvez poser des questions au communicant, qui ne répond que par « oui » ou « non ».',
  },
};

export const MIN_DURATION_SEC = 60;
export const MAX_DURATION_SEC = 1800;
export const DEFAULT_DURATION_SEC = 300;
export const MAX_ROUNDS = 8;
/** Délai de grâce après la fin du temps pour recevoir les derniers traits (envois en cours). */
export const GRACE_MS = 5000;
export const MAX_NICKNAME = 20;

export type DrawConfig = {
  /** Nombre de joueurs maximum (communicant compris), de 2 à 4. */
  maxPlayers: number;
  difficulty: Difficulty;
  durationSec: number;
  questionMode: QuestionMode;
  rounds: number;
};

export type DrawStatus = 'lobby' | 'assigning' | 'drawing' | 'reveal' | 'game_over';

export type DrawPlayer = {
  id: string;
  nickname: string;
  /** Ordre d'arrivée : sert à la rotation des rôles. */
  joinedAt: number;
  /** Compte du joueur (jamais exposé aux écrans). */
  userId?: string;
  participantId?: string | null;
  /** Mode essai (formateur qui joue) : aucun résultat enregistré. */
  trial?: boolean;
};

export type DrawRound = {
  number: number;
  imageId: string;
  communicatorId: string;
  /** Les dessinateurs de la manche (tous les joueurs sauf le communicant). */
  drawerIds: string[];
  /** Couleurs de chaque dessinateur (au moins une), vides tant que le communicant n'a pas validé. */
  colors: Record<string, DrawColor[]>;
  /** Début et fin du dessin : nuls tant que les couleurs ne sont pas réparties. */
  startedAt: number | null;
  endsAt: number | null;
  /** Création de la manche (image affichée au communicant) : sert à mesurer le temps de répartition. */
  createdAt: number;
  strokes: Record<string, Stroke[]>;
  /** Dessinateurs qui ont envoyé leur dessin final. */
  submitted: string[];
  /** Instant (serveur) de l'envoi final de chaque dessinateur. */
  submittedAt: Record<string, number>;
  /** Indicateurs déclarés par l'écran de chaque dessinateur (nettoyés). */
  clientStats: Record<string, ClientStats>;
  /** Répartition des couleurs : durée et modifications côté communicant. */
  assignment?: { assignMs: number; reassignments: number };
  finishedAt?: number;
  finishedBy?: 'time' | 'host' | 'all';
};

export type DrawState = {
  gameId: string;
  code: string;
  status: DrawStatus;
  hostId: string;
  hostUserId?: string;
  players: Record<string, DrawPlayer>;
  config: DrawConfig;
  /** Images déjà jouées dans cette partie (pas de répétition tant qu'il en reste). */
  usedImageIds: string[];
  round?: DrawRound;
  /** Manches terminées (images, communicants), pour le résumé de fin. */
  history: { number: number; imageId: string; communicatorId: string }[];
  createdAt: number;
  finishedAt?: number;
};

export type DrawRefusal =
  | 'bad_config' | 'not_lobby' | 'full' | 'nickname_taken' | 'nickname_invalid'
  | 'not_enough_players' | 'unknown_player' | 'not_drawing' | 'not_reveal' | 'not_a_drawer'
  | 'too_late' | 'too_early' | 'no_image' | 'game_over'
  | 'not_assigning' | 'not_communicator' | 'bad_assignment';

export function validateConfig(raw: Partial<DrawConfig>): EngineResult<DrawConfig, 'bad_config'> {
  const maxPlayers = Number(raw.maxPlayers);
  const durationSec = Number(raw.durationSec);
  const rounds = Number(raw.rounds);
  const difficulty = raw.difficulty;
  const mode = raw.questionMode;
  if (!Number.isInteger(maxPlayers) || maxPlayers < 2 || maxPlayers > 4) return fail('bad_config');
  if (!Number.isInteger(durationSec) || durationSec < MIN_DURATION_SEC || durationSec > MAX_DURATION_SEC) return fail('bad_config');
  if (!Number.isInteger(rounds) || rounds < 1 || rounds > MAX_ROUNDS) return fail('bad_config');
  if (difficulty !== 'facile' && difficulty !== 'moyen' && difficulty !== 'difficile') return fail('bad_config');
  if (mode !== 'libre' && mode !== 'communicant' && mode !== 'oui_non') return fail('bad_config');
  return ok({ maxPlayers, durationSec, rounds, difficulty, questionMode: mode });
}

export function newDrawGame(input: { gameId: string; code: string; hostId: string; hostUserId?: string; config: DrawConfig; now: number }): DrawState {
  return {
    gameId: input.gameId,
    code: input.code,
    status: 'lobby',
    hostId: input.hostId,
    hostUserId: input.hostUserId,
    players: {},
    config: input.config,
    usedImageIds: [],
    history: [],
    createdAt: input.now,
  };
}

export const playerList = (state: DrawState): DrawPlayer[] => Object.values(state.players).sort((a, b) => a.joinedAt - b.joinedAt || a.id.localeCompare(b.id));

/** Place d'un compte dans la partie (un compte = une place), ou undefined. */
export const findPlayerByUser = (state: DrawState, userId: string): DrawPlayer | undefined => Object.values(state.players).find((player) => player.userId === userId);

/** Pseudo : 2 à 20 caractères, espaces normalisés (le filtre de contenu est celui des autres jeux, côté route). */
export const normalizeNickname = (value: string): string => value.replace(/\s+/g, ' ').trim();

export function joinGame(
  state: DrawState,
  input: { id: string; nickname: string; userId?: string; participantId?: string | null; trial?: boolean; now: number },
): EngineResult<DrawState, DrawRefusal> {
  // Même compte = même place (reconnexion), à tout moment.
  if (input.userId) {
    const existing = Object.values(state.players).find((player) => player.userId === input.userId);
    if (existing) return ok(state);
  }
  if (state.status !== 'lobby') return fail('not_lobby');
  if (Object.keys(state.players).length >= state.config.maxPlayers) return fail('full');
  const nickname = normalizeNickname(input.nickname);
  if (nickname.length < 2 || nickname.length > MAX_NICKNAME) return fail('nickname_invalid');
  if (Object.values(state.players).some((player) => player.nickname.toLowerCase() === nickname.toLowerCase())) return fail('nickname_taken');
  const player: DrawPlayer = { id: input.id, nickname, joinedAt: input.now, userId: input.userId, participantId: input.participantId, trial: input.trial };
  return ok({ ...state, players: { ...state.players, [player.id]: player } });
}

export function leaveLobby(state: DrawState, playerId: string): EngineResult<DrawState, DrawRefusal> {
  if (state.status !== 'lobby') return fail('not_lobby');
  if (!state.players[playerId]) return fail('unknown_player');
  const rest = Object.fromEntries(Object.entries(state.players).filter(([id]) => id !== playerId));
  return ok({ ...state, players: rest });
}

/** Répartit les couleurs de l'image entre les dessinateurs (tourniquet). Un dessinateur seul les a toutes. */
export function assignColors(imageColors: readonly DrawColor[], drawerIds: readonly string[]): Record<string, DrawColor[]> {
  const result: Record<string, DrawColor[]> = {};
  drawerIds.forEach((id) => { result[id] = []; });
  if (drawerIds.length === 0) return result;
  imageColors.forEach((color, index) => { result[drawerIds[index % drawerIds.length]!]!.push(color); });
  return result;
}

/**
 * Choisit une image de la difficulté voulue, pas encore jouée, avec au moins autant de couleurs que de
 * dessinateurs (chacun a sa couleur). Si tout a été joué, on repart de zéro pour cette difficulté.
 */
export function pickImage(difficulty: Difficulty, drawerCount: number, usedIds: readonly string[], rng: () => number): DrawImage | null {
  const fits = (image: DrawImage) => image.difficulty === difficulty && colorsOf(image).length >= drawerCount;
  let pool = IMAGES.filter((image) => fits(image) && !usedIds.includes(image.id));
  if (pool.length === 0) pool = IMAGES.filter(fits);
  if (pool.length === 0) return null;
  return pool[Math.min(pool.length - 1, Math.floor(rng() * pool.length))]!;
}

function beginRound(state: DrawState, number: number, communicatorId: string, now: number, rng: () => number): EngineResult<DrawState, DrawRefusal> {
  const players = playerList(state);
  const drawerIds = players.filter((player) => player.id !== communicatorId).map((player) => player.id);
  const image = pickImage(state.config.difficulty, drawerIds.length, state.usedImageIds, rng);
  if (!image) return fail('no_image');
  const round: DrawRound = {
    number,
    imageId: image.id,
    communicatorId,
    drawerIds,
    colors: {},
    startedAt: null,
    endsAt: null,
    createdAt: now,
    strokes: {},
    submitted: [],
    submittedAt: {},
    clientStats: {},
  };
  return ok({ ...state, status: 'assigning', round, usedImageIds: [...state.usedImageIds, image.id] });
}

/** Lance la première manche : l'animateur choisit le communicant. */
export function startGame(state: DrawState, input: { communicatorId: string; now: number; rng: () => number }): EngineResult<DrawState, DrawRefusal> {
  if (state.status !== 'lobby') return fail('not_lobby');
  if (Object.keys(state.players).length < 2) return fail('not_enough_players');
  if (!state.players[input.communicatorId]) return fail('unknown_player');
  return beginRound(state, 1, input.communicatorId, input.now, input.rng);
}

/** Communicant suivant : le joueur qui arrive après l'actuel dans l'ordre d'arrivée (rotation circulaire). */
export function nextCommunicator(state: DrawState, currentId: string): string {
  const order = playerList(state).map((player) => player.id);
  const index = order.indexOf(currentId);
  return order[(index + 1) % order.length]!;
}

/**
 * Vérifie une répartition des couleurs : chaque dessinateur de la manche reçoit au moins une couleur, chaque
 * couleur de l'image est donnée à un seul dessinateur, et aucune couleur étrangère à l'image n'est utilisée.
 */
export function checkAssignment(round: DrawRound, assignment: Record<string, readonly DrawColor[]>): DrawRefusal | null {
  const image = imageById(round.imageId);
  if (!image) return 'no_image';
  const imageColors = colorsOf(image);
  const ids = Object.keys(assignment);
  if (ids.length !== round.drawerIds.length || !ids.every((id) => round.drawerIds.includes(id))) return 'bad_assignment';
  const given = ids.flatMap((id) => assignment[id] ?? []);
  if (ids.some((id) => (assignment[id] ?? []).length === 0)) return 'bad_assignment';
  if (given.length !== imageColors.length || new Set(given).size !== given.length) return 'bad_assignment';
  if (!given.every((color) => imageColors.includes(color))) return 'bad_assignment';
  return null;
}

/**
 * Le communicant attribue les couleurs aux dessinateurs et lance le dessin : le chronomètre démarre ici.
 * Avec `by: 'host'` (secours si le communicant est absent), l'animateur applique la répartition automatique.
 */
export function assignAndStart(
  state: DrawState,
  input: { by: 'communicant' | 'host'; playerId?: string; assignment?: Record<string, readonly DrawColor[]>; reassignments?: number; now: number },
): EngineResult<DrawState, DrawRefusal> {
  const round = state.round;
  if (state.status !== 'assigning' || !round) return fail('not_assigning');
  const image = imageById(round.imageId);
  if (!image) return fail('no_image');
  let assignment: Record<string, readonly DrawColor[]>;
  if (input.by === 'communicant') {
    if (!input.playerId || input.playerId !== round.communicatorId) return fail('not_communicator');
    assignment = input.assignment ?? {};
  } else {
    assignment = assignColors(colorsOf(image), round.drawerIds);
  }
  const problem = checkAssignment(round, assignment);
  if (problem) return fail(problem);
  const colors: Record<string, DrawColor[]> = {};
  round.drawerIds.forEach((id) => { colors[id] = [...assignment[id]!]; });
  const reassignments = Math.min(500, Math.max(0, Math.round(Number(input.reassignments) || 0)));
  const assigned = { assignMs: Math.max(0, input.now - round.createdAt), reassignments };
  return ok({ ...state, status: 'drawing', round: { ...round, colors, assignment: assigned, startedAt: input.now, endsAt: input.now + state.config.durationSec * 1000 } });
}

/**
 * Enregistre les traits d'un dessinateur (sauvegarde régulière, puis envoi final avec `final: true`).
 * Les traits remplacent les précédents du même joueur. Refusé après la fin du temps + délai de grâce.
 */
export function saveStrokes(state: DrawState, input: { playerId: string; strokes: unknown; stats?: unknown; final?: boolean; now: number }): EngineResult<DrawState, DrawRefusal> {
  const round = state.round;
  if (state.status !== 'drawing' || !round) return fail('not_drawing');
  const colors = round.colors[input.playerId];
  if (!state.players[input.playerId]) return fail('unknown_player');
  if (!colors) return fail('not_a_drawer');
  if (round.endsAt === null || input.now > round.endsAt + GRACE_MS) return fail('too_late');
  const strokes = sanitizeStrokes(input.strokes, colors);
  const submitted = input.final && !round.submitted.includes(input.playerId) ? [...round.submitted, input.playerId] : round.submitted;
  const submittedAt = input.final && round.submittedAt[input.playerId] === undefined ? { ...round.submittedAt, [input.playerId]: input.now } : round.submittedAt;
  const clientStats = input.stats === undefined ? round.clientStats : { ...round.clientStats, [input.playerId]: sanitizeClientStats(input.stats) };
  return ok({ ...state, round: { ...round, strokes: { ...round.strokes, [input.playerId]: strokes }, submitted, submittedAt, clientStats } });
}

/** Temps écoulé ? (avec le délai de grâce, pour laisser arriver les derniers envois). */
export const isTimeUp = (state: DrawState, now: number): boolean => state.round?.endsAt != null && now >= state.round.endsAt;
export const isGraceOver = (state: DrawState, now: number): boolean => state.round?.endsAt != null && now >= state.round.endsAt + GRACE_MS;

/**
 * Passe à la révélation : à la demande de l'animateur (à tout moment), quand tous les dessinateurs ont
 * envoyé leur dessin, ou une fois le temps et le délai de grâce écoulés.
 */
export function finishRound(state: DrawState, input: { by: 'host' | 'time' | 'all'; now: number }): EngineResult<DrawState, DrawRefusal> {
  const round = state.round;
  if (state.status !== 'drawing' || !round) return fail('not_drawing');
  const drawerIds = Object.keys(round.colors);
  if (input.by === 'all' && !drawerIds.every((id) => round.submitted.includes(id))) return fail('too_early');
  if (input.by === 'time' && !isGraceOver(state, input.now)) return fail('too_early');
  return ok({ ...state, status: 'reveal', round: { ...round, finishedAt: input.now, finishedBy: input.by } });
}

/** Manche suivante (rotation du communicant) ou fin de partie après la dernière manche. */
export function nextRound(state: DrawState, input: { now: number; rng: () => number }): EngineResult<DrawState, DrawRefusal> {
  const round = state.round;
  if (state.status !== 'reveal' || !round) return fail('not_reveal');
  const history = [...state.history, { number: round.number, imageId: round.imageId, communicatorId: round.communicatorId }];
  if (round.number >= state.config.rounds) return ok({ ...state, status: 'game_over', history, finishedAt: input.now });
  return beginRound({ ...state, history }, round.number + 1, nextCommunicator(state, round.communicatorId), input.now, input.rng);
}

/** Arrêt anticipé de la partie par l'animateur (depuis la révélation ou le salon). */
export function endGame(state: DrawState, now: number): EngineResult<DrawState, DrawRefusal> {
  if (state.status === 'game_over') return fail('game_over');
  const history = state.round && state.status === 'reveal' ? [...state.history, { number: state.round.number, imageId: state.round.imageId, communicatorId: state.round.communicatorId }] : state.history;
  return ok({ ...state, status: 'game_over', history, finishedAt: now });
}

/** Indicateurs de la manche en cours (ou terminée), par joueur : à l'usage de l'animateur et du débriefing. */
export function roundKpis(state: DrawState): Record<string, PlayerKpis> {
  const round = state.round;
  const result: Record<string, PlayerKpis> = {};
  if (!round) return result;
  const drawingMs = round.startedAt !== null && round.finishedAt !== undefined ? round.finishedAt - round.startedAt : null;
  result[round.communicatorId] = {
    role: 'communicant',
    assignMs: round.assignment?.assignMs ?? null,
    reassignments: round.assignment?.reassignments ?? 0,
    drawingMs,
  };
  for (const id of round.drawerIds) {
    const reported = round.clientStats[id] ?? { strokesDrawn: 0, undos: 0, clears: 0, activeMs: 0, firstStrokeMs: null, longestPauseMs: 0 };
    const kept = strokeKpis(round.strokes[id] ?? []);
    const submittedAt = round.submittedAt[id];
    const submittedAfterMs = submittedAt !== undefined && round.startedAt !== null ? Math.max(0, submittedAt - round.startedAt) : null;
    const elapsed = submittedAfterMs ?? drawingMs;
    const drawn = Math.max(reported.strokesDrawn, kept.strokes);
    const kpis: DrawerKpis = {
      role: 'drawer',
      colors: round.colors[id] ?? [],
      fromStrokes: kept,
      reported,
      submittedAfterMs,
      activeShare: elapsed && elapsed > 0 ? Math.min(1, Math.round((reported.activeMs / elapsed) * 100) / 100) : null,
      revisionShare: drawn > 0 ? Math.round(((drawn - kept.strokes) / drawn) * 100) / 100 : null,
    };
    result[id] = kpis;
  }
  return result;
}

// ── Vues publiques : ce que chaque écran a le droit de savoir ──────────────────────────────────

export type DrawRole = 'host' | 'communicant' | 'drawer' | 'none';

export type DrawView = {
  gameId: string;
  code: string;
  status: DrawStatus;
  config: DrawConfig;
  players: { id: string; nickname: string; isCommunicator: boolean; hasSubmitted: boolean }[];
  me: { role: DrawRole; playerId?: string; colors?: DrawColor[] };
  round?: {
    number: number;
    total: number;
    /** Nuls tant que le communicant n'a pas réparti les couleurs. */
    startedAt: number | null;
    endsAt: number | null;
    communicatorId: string;
    drawerIds: string[];
    /** Image de référence : au communicant, à l'animateur et, après la fin de la manche, à tous. Jamais aux dessinateurs avant. */
    imageId?: string;
    /** Couleur de chaque dessinateur (publique : sert à la légende de la révélation). */
    colors: Record<string, DrawColor[]>;
    /** Traits de tous les dessinateurs : seulement à la révélation. */
    strokes?: Record<string, Stroke[]>;
    finishedBy?: 'time' | 'host' | 'all';
  };
  history: DrawState['history'];
  /** Indicateurs d'observation : animateur seulement. */
  kpis?: Record<string, PlayerKpis>;
};

/** Vue de l'écran de `viewer` : 'host' pour l'animateur, sinon l'identifiant du joueur. */
export function viewFor(state: DrawState, viewer: { kind: 'host' } | { kind: 'player'; playerId: string } | { kind: 'none' }): DrawView {
  const round = state.round;
  const playerId = viewer.kind === 'player' ? viewer.playerId : undefined;
  const isCommunicant = Boolean(round && playerId && round.communicatorId === playerId);
  const isDrawer = Boolean(round && playerId && round.drawerIds.includes(playerId));
  const revealed = state.status === 'reveal' || state.status === 'game_over';
  const role: DrawRole = viewer.kind === 'host' ? 'host' : isCommunicant ? 'communicant' : isDrawer ? 'drawer' : 'none';
  const seesImage = revealed || viewer.kind === 'host' || isCommunicant;
  return {
    gameId: state.gameId,
    code: state.code,
    status: state.status,
    config: state.config,
    players: playerList(state).map((player) => ({
      id: player.id,
      nickname: player.nickname,
      isCommunicator: Boolean(round && round.communicatorId === player.id),
      hasSubmitted: Boolean(round?.submitted.includes(player.id)),
    })),
    me: { role, playerId, colors: playerId && round?.colors[playerId] ? round.colors[playerId] : undefined },
    round: round
      ? {
          number: round.number,
          total: state.config.rounds,
          startedAt: round.startedAt,
          endsAt: round.endsAt,
          communicatorId: round.communicatorId,
          drawerIds: round.drawerIds,
          imageId: seesImage ? round.imageId : undefined,
          colors: round.colors,
          strokes: revealed ? round.strokes : undefined,
          finishedBy: round.finishedBy,
        }
      : undefined,
    history: state.history,
    kpis: viewer.kind === 'host' ? roundKpis(state) : undefined,
  };
}

export { DRAW_COLOR_KEYS, imageById };
