'use client';

import { useState, type FormEvent } from 'react';

import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/form';
import { Card, CardBody, Notice } from '@/components/ui/primitives';
import { call } from '@/lib/jeux/client-http';

/** Le joueur rejoint sa place dans la partie HAPPI Leadership (ticket du QR code, pseudo affiché par le jeu). */
export function LeadershipJoin({ ticket, defaultNickname, trial }: { ticket: string; defaultNickname: string; trial: boolean }) {
  const [nickname, setNickname] = useState(defaultNickname);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [joined, setJoined] = useState(false);

  if (!ticket) {
    return (
      <Notice variant="warning" title="QR code incomplet">
        Scannez à nouveau le QR code affiché par le jeu HAPPI Leadership.
      </Notice>
    );
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const result = await call<{ ok: true }>('/api/jeux/leadership/tickets/claim', { method: 'POST', body: { ticket, nickname } });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setJoined(true);
  }

  if (joined) {
    return (
      <Notice variant="success" title="Vous avez rejoint la partie">
        Votre pseudo apparaît sur l’écran du jeu. Prenez une manette et appuyez sur un bouton pour vous installer. Vous
        pouvez ranger votre téléphone.
      </Notice>
    );
  }

  return (
    <Card>
      <CardBody>
        <form onSubmit={submit} className="grid max-w-md gap-4">
          <h1 className="text-xl font-semibold text-ink">HAPPI Leadership — une partie vous attend</h1>
          {trial ? (
            <Notice variant="info">Vous êtes animateur : vous jouez en mode essai, aucun résultat n’est conservé.</Notice>
          ) : (
            <p className="text-sm text-ink-muted">
              Ce jeu sert à observer la coopération et le leadership. Les indicateurs de la partie sont visibles de vos
              formateurs ; ils ne comptent pas dans votre bilan.
            </p>
          )}
          <Field label="Pseudo affiché par le jeu" error={error} required>
            {({ id, describedBy, invalid }) => (
              <Input id={id} aria-describedby={describedBy} aria-invalid={invalid} value={nickname} maxLength={20} onChange={(event) => setNickname(event.target.value)} />
            )}
          </Field>
          <Button type="submit" disabled={busy || nickname.trim().length < 2}>
            {busy ? 'Connexion…' : 'Rejoindre la partie'}
          </Button>
        </form>
      </CardBody>
    </Card>
  );
}
