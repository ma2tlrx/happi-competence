import { describe, expect, it } from 'vitest';

import {
  GRACE_MS, assignColors, endGame, finishRound, joinGame, newDrawGame, nextCommunicator, nextRound, pickImage, playerList,
  saveStrokes, startGame, validateConfig, viewFor, type DrawConfig, type DrawState,
} from './engine';
import { IMAGES, colorsOf, imageById } from './images';

function seeded(seed = 11) {
  let x = seed;
  return () => {
    x = (x * 1664525 + 1013904223) % 4294967296;
    return x / 4294967296;
  };
}

const config: DrawConfig = { maxPlayers: 4, difficulty: 'moyen', durationSec: 300, questionMode: 'libre', rounds: 3 };
const T0 = 1_000_000;

function lobby(names = ['Alice', 'Bruno', 'Chloé', 'Dylan'], overrides: Partial<DrawConfig> = {}): DrawState {
  let state = newDrawGame({ gameId: 'g1', code: 'ABC234', hostId: 'host', hostUserId: 'u-host', config: { ...config, ...overrides }, now: T0 });
  names.forEach((name, index) => {
    const result = joinGame(state, { id: `p${index + 1}`, nickname: name, userId: `u${index + 1}`, participantId: `part${index + 1}`, now: T0 + index });
    if (!result.ok) throw new Error(result.code);
    state = result.result;
  });
  return state;
}

function started(names?: string[], overrides: Partial<DrawConfig> = {}, communicatorId = 'p1', rng = seeded()): DrawState {
  const result = startGame(lobby(names, overrides), { communicatorId, now: T0 + 1000, rng });
  if (!result.ok) throw new Error(result.code);
  return result.result;
}

describe('configuration', () => {
  it('accepte une configuration valide et refuse le reste', () => {
    expect(validateConfig(config).ok).toBe(true);
    for (const bad of [{ maxPlayers: 1 }, { maxPlayers: 5 }, { durationSec: 10 }, { durationSec: 99999 }, { rounds: 0 }, { rounds: 99 }, { difficulty: 'expert' }, { questionMode: 'x' }] as Partial<DrawConfig>[]) {
      expect(validateConfig({ ...config, ...bad }), JSON.stringify(bad)).toEqual({ ok: false, code: 'bad_config' });
    }
  });
});

describe('salon', () => {
  it('limite le nombre de joueurs et refuse les pseudos en double ou trop courts', () => {
    const state = lobby(['Alice', 'Bruno'], { maxPlayers: 2 });
    expect(joinGame(state, { id: 'p9', nickname: 'Chloé', userId: 'u9', now: T0 })).toEqual({ ok: false, code: 'full' });
    const open = lobby(['Alice']);
    expect(joinGame(open, { id: 'p2', nickname: ' alice ', userId: 'u2', now: T0 })).toEqual({ ok: false, code: 'nickname_taken' });
    expect(joinGame(open, { id: 'p2', nickname: 'A', userId: 'u2', now: T0 })).toEqual({ ok: false, code: 'nickname_invalid' });
    expect(joinGame(open, { id: 'p2', nickname: 'x'.repeat(21), userId: 'u2', now: T0 })).toEqual({ ok: false, code: 'nickname_invalid' });
  });

  it('rend la même place au même compte, même après le début', () => {
    const state = started();
    const again = joinGame(state, { id: 'nouveau', nickname: 'Autre', userId: 'u2', now: T0 + 9 });
    expect(again.ok && Object.keys(again.result.players).length).toBe(4);
    expect(joinGame(state, { id: 'p9', nickname: 'Tard', userId: 'u9', now: T0 })).toEqual({ ok: false, code: 'not_lobby' });
  });

  it('exige au moins 2 joueurs et un communicant parmi eux', () => {
    const one = lobby(['Alice']);
    expect(startGame(one, { communicatorId: 'p1', now: T0, rng: seeded() })).toEqual({ ok: false, code: 'not_enough_players' });
    expect(startGame(lobby(), { communicatorId: 'inconnu', now: T0, rng: seeded() })).toEqual({ ok: false, code: 'unknown_player' });
  });
});

describe('attribution des couleurs et de l’image', () => {
  it('répartit les couleurs entre les dessinateurs, un dessinateur seul les ayant toutes', () => {
    expect(assignColors(['rouge', 'bleu', 'jaune'], ['a', 'b', 'c'])).toEqual({ a: ['rouge'], b: ['bleu'], c: ['jaune'] });
    expect(assignColors(['rouge', 'bleu', 'jaune'], ['a', 'b'])).toEqual({ a: ['rouge', 'jaune'], b: ['bleu'] });
    expect(assignColors(['rouge', 'bleu', 'jaune'], ['a'])).toEqual({ a: ['rouge', 'bleu', 'jaune'] });
    expect(assignColors(['rouge'], [])).toEqual({});
  });

  it('choisit une image de la bonne difficulté, avec une couleur par dessinateur, sans répétition', () => {
    const rng = seeded(3);
    const used: string[] = [];
    for (let i = 0; i < 8; i += 1) {
      const image = pickImage('moyen', 3, used, rng)!;
      expect(image.difficulty).toBe('moyen');
      expect(colorsOf(image).length).toBeGreaterThanOrEqual(3);
      expect(used).not.toContain(image.id);
      used.push(image.id);
    }
    // Tout a été joué : on repart de zéro plutôt que de bloquer la partie.
    expect(pickImage('moyen', 3, used, rng)?.difficulty).toBe('moyen');
    expect(IMAGES.some((image) => image.difficulty === 'difficile')).toBe(true);
  });

  it('démarre la manche 1 : communicant choisi, couleurs aux dessinateurs, fin à la durée voulue', () => {
    const state = started();
    const round = state.round!;
    expect(state.status).toBe('drawing');
    expect(round.communicatorId).toBe('p1');
    expect(Object.keys(round.colors).sort()).toEqual(['p2', 'p3', 'p4']);
    expect(new Set(Object.values(round.colors).flat()).size).toBe(colorsOf(imageById(round.imageId)!).length);
    expect(round.endsAt - round.startedAt).toBe(300_000);
    expect(state.usedImageIds).toEqual([round.imageId]);
  });
});

describe('confidentialité des vues', () => {
  it('ne montre jamais l’image de référence aux dessinateurs avant la révélation', () => {
    const state = started();
    const imageId = state.round!.imageId;
    expect(viewFor(state, { kind: 'player', playerId: 'p1' }).round?.imageId).toBe(imageId);
    expect(viewFor(state, { kind: 'host' }).round?.imageId).toBe(imageId);
    for (const id of ['p2', 'p3', 'p4']) {
      const view = viewFor(state, { kind: 'player', playerId: id });
      expect(view.me.role).toBe('drawer');
      expect(view.round?.imageId).toBeUndefined();
      expect(JSON.stringify(view)).not.toContain(imageId);
      expect(view.me.colors?.length).toBeGreaterThan(0);
    }
    expect(viewFor(state, { kind: 'none' }).round?.imageId).toBeUndefined();
  });

  it('ne laisse voir les traits de personne pendant le dessin, puis tout à la révélation', () => {
    let state = started();
    const saved = saveStrokes(state, { playerId: 'p2', strokes: [{ color: state.round!.colors.p2![0], w: 0.01, pts: [[0.1, 0.1], [0.2, 0.2]] }], now: T0 + 5000 });
    if (!saved.ok) throw new Error(saved.code);
    state = saved.result;
    expect(viewFor(state, { kind: 'host' }).round?.strokes).toBeUndefined();
    expect(viewFor(state, { kind: 'player', playerId: 'p3' }).round?.strokes).toBeUndefined();
    const revealed = finishRound(state, { by: 'host', now: T0 + 6000 });
    if (!revealed.ok) throw new Error(revealed.code);
    const view = viewFor(revealed.result, { kind: 'player', playerId: 'p3' });
    expect(view.round?.imageId).toBe(state.round!.imageId);
    expect(view.round?.strokes?.p2).toHaveLength(1);
  });
});

describe('dessin et fin de manche', () => {
  it('accepte seulement les dessinateurs, avec leurs couleurs', () => {
    const state = started();
    const colors = state.round!.colors;
    const own = colors.p2![0]!;
    const foreign = colors.p3![0]!;
    expect(saveStrokes(state, { playerId: 'p1', strokes: [], now: T0 + 2000 })).toEqual({ ok: false, code: 'not_a_drawer' });
    expect(saveStrokes(state, { playerId: 'zzz', strokes: [], now: T0 + 2000 })).toEqual({ ok: false, code: 'unknown_player' });
    const result = saveStrokes(state, { playerId: 'p2', strokes: [{ color: own, w: 0.01, pts: [[0.5, 0.5]] }, { color: foreign, w: 0.01, pts: [[0.5, 0.5]] }], now: T0 + 2000 });
    expect(result.ok && result.result.round!.strokes.p2).toHaveLength(1);
  });

  it('remplace les traits précédents et n’enregistre l’envoi final qu’une fois', () => {
    let state = started();
    const color = state.round!.colors.p2![0]!;
    for (const final of [false, true, true]) {
      const next = saveStrokes(state, { playerId: 'p2', strokes: [{ color, w: 0.01, pts: [[0.1, 0.1]] }], final, now: T0 + 3000 });
      if (!next.ok) throw new Error(next.code);
      state = next.result;
    }
    expect(state.round!.strokes.p2).toHaveLength(1);
    expect(state.round!.submitted).toEqual(['p2']);
  });

  it('refuse les traits reçus après le temps et le délai de grâce', () => {
    const state = started();
    const color = state.round!.colors.p2![0]!;
    const strokes = [{ color, w: 0.01, pts: [[0.1, 0.1]] }];
    const endsAt = state.round!.endsAt;
    expect(saveStrokes(state, { playerId: 'p2', strokes, now: endsAt + GRACE_MS - 1 }).ok).toBe(true);
    expect(saveStrokes(state, { playerId: 'p2', strokes, now: endsAt + GRACE_MS + 1 })).toEqual({ ok: false, code: 'too_late' });
  });

  it('passe à la révélation : à la demande de l’animateur, quand tous ont envoyé, ou à la fin du temps', () => {
    const state = started();
    const endsAt = state.round!.endsAt;
    expect(finishRound(state, { by: 'all', now: T0 + 2000 })).toEqual({ ok: false, code: 'too_early' });
    expect(finishRound(state, { by: 'time', now: endsAt })).toEqual({ ok: false, code: 'too_early' });
    expect(finishRound(state, { by: 'time', now: endsAt + GRACE_MS }).ok).toBe(true);
    expect(finishRound(state, { by: 'host', now: T0 + 2000 }).ok).toBe(true);

    let all = state;
    for (const id of ['p2', 'p3', 'p4']) {
      const next = saveStrokes(all, { playerId: id, strokes: [], final: true, now: T0 + 4000 });
      if (!next.ok) throw new Error(next.code);
      all = next.result;
    }
    const done = finishRound(all, { by: 'all', now: T0 + 4001 });
    expect(done.ok && done.result.status).toBe('reveal');
    // Une fois révélé, plus aucun trait n'est accepté.
    expect(done.ok && saveStrokes(done.result, { playerId: 'p2', strokes: [], now: T0 + 4002 })).toEqual({ ok: false, code: 'not_drawing' });
  });
});

describe('rotation et fin de partie', () => {
  it('fait tourner le communicant dans l’ordre d’arrivée, sans répéter l’image', () => {
    const rng = seeded(5);
    let state = started(undefined, { rounds: 4 }, 'p3', rng);
    const seen: string[] = [state.round!.communicatorId];
    const images: string[] = [state.round!.imageId];
    for (let i = 0; i < 3; i += 1) {
      const revealed = finishRound(state, { by: 'host', now: T0 + 10_000 + i });
      if (!revealed.ok) throw new Error(revealed.code);
      const next = nextRound(revealed.result, { now: T0 + 20_000 + i, rng });
      if (!next.ok) throw new Error(next.code);
      state = next.result;
      seen.push(state.round!.communicatorId);
      images.push(state.round!.imageId);
    }
    expect(seen).toEqual(['p3', 'p4', 'p1', 'p2']);
    expect(new Set(images).size).toBe(4);
    expect(nextCommunicator(state, 'p4')).toBe('p1');
  });

  it('termine la partie après la dernière manche, avec l’historique', () => {
    const rng = seeded(9);
    let state = started(['Alice', 'Bruno'], { rounds: 2, maxPlayers: 2 }, 'p1', rng);
    expect(Object.keys(state.round!.colors)).toEqual(['p2']);
    for (let i = 0; i < 2; i += 1) {
      const revealed = finishRound(state, { by: 'host', now: T0 + 9000 });
      if (!revealed.ok) throw new Error(revealed.code);
      const next = nextRound(revealed.result, { now: T0 + 9500, rng });
      if (!next.ok) throw new Error(next.code);
      state = next.result;
    }
    expect(state.status).toBe('game_over');
    expect(state.history.map((entry) => entry.communicatorId)).toEqual(['p1', 'p2']);
    expect(nextRound(state, { now: T0, rng })).toEqual({ ok: false, code: 'not_reveal' });
    expect(endGame(state, T0)).toEqual({ ok: false, code: 'game_over' });
  });

  it('peut être arrêtée par l’animateur depuis le salon', () => {
    const result = endGame(lobby(), T0 + 5);
    expect(result.ok && result.result.status).toBe('game_over');
    expect(playerList(lobby()).map((player) => player.nickname)).toEqual(['Alice', 'Bruno', 'Chloé', 'Dylan']);
  });
});
