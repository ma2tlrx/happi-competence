import os from 'node:os';
import { monitorEventLoopDelay } from 'node:perf_hooks';

import { connection, NextResponse } from 'next/server';

import { getCurrentUser } from '@/lib/auth/session';
import { checkDatabase } from '@/lib/ops/health';
import { createClient } from '@/lib/supabase/server';

/**
 * Diagnostic de lenteur (administrateur uniquement), mesuré DEPUIS le serveur d'hébergement :
 * - serveur LWS : depuis quand le processus tourne (redémarrages, mises en veille), mémoire, charge, retard de la boucle
 *   d'événements (processeur saturé) ;
 * - Supabase : temps d'aller-retour vers la base (requête vide, puis lecture du compte), vers le serveur d'authentification ;
 * - type de signature des jetons de connexion (HS256 : un appel réseau de plus par page ; ES256 : vérification locale).
 * Aucune donnée personnelle, aucune clé : seulement des durées et des compteurs.
 */
const loop = monitorEventLoopDelay({ resolution: 20 });
loop.enable();
const startedAt = Date.now();
let requests = 0;

const ms = (value: number) => Math.round(value * 10) / 10;
const mb = (bytes: number) => Math.round(bytes / 1024 / 1024);

async function timed(run: () => Promise<unknown>): Promise<number | null> {
  const start = performance.now();
  try {
    await run();
    return ms(performance.now() - start);
  } catch {
    return null;
  }
}

function summary(values: (number | null)[]) {
  const ok = values.filter((value): value is number => value !== null).sort((a, b) => a - b);
  if (!ok.length) return { echecs: values.length };
  return { min: ok[0], mediane: ok[Math.floor(ok.length / 2)], max: ok[ok.length - 1], echecs: values.length - ok.length };
}

export async function GET() {
  await connection();
  requests += 1;
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Authentification requise.' }, { status: 401 });
  if (user.role !== 'admin') return NextResponse.json({ error: 'Accès refusé.' }, { status: 403 });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '';
  const supabase = await createClient();

  // Mesures en série (et non en parallèle) : chaque valeur est un aller-retour isolé.
  const database: (number | null)[] = [];
  for (let i = 0; i < 8; i += 1) {
    const check = await checkDatabase(5000);
    database.push(check.ok ? check.latencyMs : null);
  }
  const account: (number | null)[] = [];
  for (let i = 0; i < 4; i += 1) account.push(await timed(async () => {
    const { error } = await supabase.rpc('my_session_context');
    if (error) throw error;
  }));
  const auth: (number | null)[] = [];
  for (let i = 0; i < 4; i += 1) auth.push(await timed(async () => {
    const response = await fetch(`${url}/auth/v1/health`, { headers: { apikey: key }, cache: 'no-store', signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error(String(response.status));
  }));

  const { data: sessionData } = await supabase.auth.getSession();
  let tokenAlgorithm = 'inconnu';
  try {
    const header = sessionData.session?.access_token.split('.')[0];
    if (header) tokenAlgorithm = String((JSON.parse(Buffer.from(header, 'base64url').toString('utf8')) as { alg?: string }).alg ?? 'inconnu');
  } catch {
    // jeton illisible : laissé « inconnu »
  }

  const memory = process.memoryUsage();
  const uptimeMin = Math.round(process.uptime() / 60);
  const body = {
    mesure: new Date().toISOString(),
    serveur: {
      processusDemarreIlYaMinutes: uptimeMin,
      appelsDiagnosticDepuisDemarrage: requests,
      memoireProcessusMo: mb(memory.rss),
      memoireTasJsMo: mb(memory.heapUsed),
      memoireMachineLibreMo: mb(os.freemem()),
      memoireMachineTotaleMo: mb(os.totalmem()),
      processeurs: os.cpus().length,
      chargeMoyenne1_5_15min: os.loadavg().map((value) => Math.round(value * 100) / 100),
      retardBoucleMs: { moyen: ms(loop.mean / 1e6), p99: ms(loop.percentile(99) / 1e6), max: ms(loop.max / 1e6) },
      depuisMinutes: Math.round((Date.now() - startedAt) / 60000),
      node: process.version,
    },
    supabase: {
      requeteVideMs: summary(database),
      lectureDuCompteMs: summary(account),
      serveurAuthentificationMs: summary(auth),
      signatureDesJetons: tokenAlgorithm,
    },
    lecture: [
      'retardBoucleMs.p99 > 100 : le processeur du serveur LWS est saturé.',
      'processusDemarreIlYaMinutes petit alors que le site tournait : l’application a redémarré (mise en veille ou mémoire dépassée).',
      'requeteVideMs.mediane > 40 : base Supabase surchargée ou éloignée de LWS (vérifier la région du projet).',
      'signatureDesJetons = HS256 : la rotation vers ES256 n’est pas terminée (un aller-retour de plus à chaque page).',
    ],
  };
  loop.reset();
  return NextResponse.json(body, { headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });
}
