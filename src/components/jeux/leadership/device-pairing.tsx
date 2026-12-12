'use client';

import { useState, type FormEvent } from 'react';

import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/form';
import { Card, CardBody, Notice } from '@/components/ui/primitives';
import { call } from '@/lib/jeux/client-http';

/** Approbation du code affiché par le jeu (animateur). Le serveur revalide le code, l'expiration et le compte. */
export function DevicePairing({ initialCode }: { initialCode: string }) {
  const [code, setCode] = useState(initialCode);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const result = await call<{ ok: true }>('/api/jeux/leadership/devices/approve', { method: 'POST', body: { userCode: code } });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setDone(true);
  }

  if (done) {
    return (
      <Notice variant="success" title="Poste appairé">
        Le jeu se connecte dans quelques secondes. Il pourra créer des parties en votre nom pendant 12 heures, ou jusqu’à ce
        qu’il soit désappairé depuis le jeu.
      </Notice>
    );
  }

  return (
    <Card>
      <CardBody>
        <form onSubmit={submit} className="grid max-w-md gap-4">
          <Field label="Code affiché par le jeu" hint="8 caractères, par exemple ABCD-EF23." error={error} required>
            {({ id, describedBy, invalid }) => (
              <Input
                id={id}
                aria-describedby={describedBy}
                aria-invalid={invalid}
                value={code}
                onChange={(event) => setCode(event.target.value)}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                maxLength={20}
                className="font-mono text-lg tracking-widest"
              />
            )}
          </Field>
          <p className="text-sm text-ink-muted">
            N’approuvez que le code affiché sur un poste que vous avez devant vous : ce poste agira en votre nom.
          </p>
          <Button type="submit" disabled={busy || code.trim().length < 8}>
            {busy ? 'Approbation…' : 'Approuver ce poste'}
          </Button>
        </form>
      </CardBody>
    </Card>
  );
}
