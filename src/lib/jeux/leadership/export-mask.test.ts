import { describe, expect, it } from 'vitest';

import { maskOtherPlayers, OTHER_PLAYER } from './export-mask';

const ME = '0b7c2a8e-1f3d-4c5b-9a6e-7d8f9e0a1b2c';
const MATE = '5e6f7a8b-9c0d-4e1f-8a2b-3c4d5e6f7a8b';

describe('maskOtherPlayers', () => {
  it('masque les autres joueurs, garde la personne et le reste du contenu', () => {
    const payload = { target_player_id: MATE, previous_player_id: ME.toUpperCase(), task_id: 'steak', nested: [{ by: MATE, n: 2 }], empty: '', ok: true };
    expect(maskOtherPlayers(payload, ME)).toEqual({
      target_player_id: OTHER_PLAYER,
      previous_player_id: ME.toUpperCase(),
      task_id: 'steak',
      nested: [{ by: OTHER_PLAYER, n: 2 }],
      empty: '',
      ok: true,
    });
  });

  it('ne modifie pas l’objet reçu', () => {
    const payload = { target_player_id: MATE };
    maskOtherPlayers(payload, ME);
    expect(payload.target_player_id).toBe(MATE);
  });
});
