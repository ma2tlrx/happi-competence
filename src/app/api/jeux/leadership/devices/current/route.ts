import { json, serverError } from '@/lib/jeux/http';
import { requireDevice } from '@/lib/jeux/leadership/device-auth';

/** Jeu HAPPI Leadership : le poste se désappaire lui-même (fin de séance). Le jeton est révoqué immédiatement. */
export async function DELETE(request: Request) {
  try {
    const guard = await requireDevice(request);
    if (!guard.ok) return guard.response;
    const { error } = await guard.db
      .from('game_leadership_devices')
      .update({ revoked_at: new Date().toISOString() })
      .eq('id', guard.device.id)
      .is('revoked_at', null);
    if (error) throw error;
    return json({ ok: true });
  } catch (cause) {
    return serverError('leadership revoke', cause);
  }
}
