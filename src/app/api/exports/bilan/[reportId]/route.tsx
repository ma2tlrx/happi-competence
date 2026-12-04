import { renderToBuffer } from '@react-pdf/renderer';
import { NextResponse, type NextRequest } from 'next/server';

import { getCurrentUser, hasPermission } from '@/lib/auth/session';
import { ReportDocument } from '@/lib/pdf/report/report-document';
import { SynthesisDocument } from '@/lib/pdf/report/synthesis-document';
import { getReport, latestValidatedEasyRead } from '@/lib/report/load';
import { createClient } from '@/lib/supabase/server';
import { isUuid } from '@/lib/utils';

export const runtime = 'nodejs';

/** Derniers aperçus générés (mémoire du processus, quelques Mo au plus). */
const previewCache = new Map<string, Buffer>();
const PREVIEW_CACHE_SIZE = 12;

/**
 * Bilan en PDF, rendu à partir de la version enregistrée (résultats figés et texte
 * de la version) : un ancien bilan se télécharge toujours à l'identique.
 * Accès : RLS — brouillons pour l'équipe du participant, bilans validés pour le
 * participant et son organisme.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ reportId: string }> }) {
  const { reportId } = await params;
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Authentification requise.' }, { status: 401 });
  if (!isUuid(reportId)) return NextResponse.json({ error: 'Bilan introuvable.' }, { status: 404 });
  if (user.role === 'organisme' && !hasPermission(user, 'org.exports')) {
    return NextResponse.json({ error: 'Téléchargement non autorisé pour ce compte.' }, { status: 403 });
  }
  const supabase = await createClient();
  const report = await getReport(supabase, reportId);
  if (!report) return NextResponse.json({ error: 'Bilan introuvable.' }, { status: 404 });
  // Synthèse de 5 pages par défaut ; « ?format=complet » : document détaillé d'origine (avec la version facile à lire).
  const complete = request.nextUrl.searchParams.get('format') === 'complet';
  const meta = { version: report.version, status: report.status, finalizedAt: report.finalizedAt, contentSource: report.contentSource };
  // Version facile à lire : seulement validée, et seulement pour un bilan validé.
  const easyRead = complete && report.status === 'final' ? await latestValidatedEasyRead(supabase, report.id) : null;

  const inline = request.nextUrl.searchParams.get('apercu') === '1';
  // Aperçu : le lecteur PDF du navigateur redemande souvent le même fichier (jusqu'à 3 fois). La génération
  // coûte cher : on garde les derniers aperçus en mémoire, par version ET date de modification du bilan
  // (les droits ont été vérifiés ci-dessus, à chaque requête).
  const cacheKey = `${report.id}:${report.updatedAt}:${complete ? 'complet' : 'synthese'}`;
  const cached = inline ? previewCache.get(cacheKey) : undefined;
  const buffer =
    cached ??
    (await renderToBuffer(
    complete ? (
      <ReportDocument
        data={report.data}
        content={report.content}
        options={report.options}
        meta={meta}
        easyRead={easyRead?.content ? { content: easyRead.content, contentSource: easyRead.contentSource, validatedAt: easyRead.validatedAt } : null}
      />
    ) : (
      <SynthesisDocument data={report.data} content={report.content} options={report.options} meta={meta} />
    ),
  ));
  if (inline && !cached) {
    previewCache.set(cacheKey, buffer);
    while (previewCache.size > PREVIEW_CACHE_SIZE) previewCache.delete(previewCache.keys().next().value!);
  }
  if (!cached) await supabase.rpc('log_event', {
    p_action: 'export.report_pdf',
    p_entity_type: 'participant',
    p_entity_id: report.participantId,
    p_metadata: { report_id: report.id, version: report.version, format: complete ? 'complet' : 'synthese' },
  });
  const slug = `${report.data.participant.firstName}-${report.data.participant.lastName}`
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9-]+/g, '-')
    .toLowerCase();
  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="bilan-happi-${slug}-v${report.version}${complete ? '-complet' : ''}.pdf"`,
      'Cache-Control': 'private, no-store',
    },
  });
}
