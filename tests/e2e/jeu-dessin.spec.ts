import { expect, test, type Browser, type Page } from '@playwright/test';

import { login } from './helpers';

/**
 * Communication par dessin, de bout en bout contre la vraie base : création par le formateur, entrée de deux participants
 * par le code, choix du communicant, répartition des couleurs par le communicant, dessin, révélation, rotation du rôle,
 * indicateurs conservés (hors bilan) et confidentialité de l'image.
 */
async function player(browser: Browser, email: string, code: string): Promise<Page> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await login(page, email);
  await page.goto(`/jouer?code=${code}`);
  await expect(page.getByRole('heading', { name: 'Choisissez votre pseudo' })).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: /Rejoindre|Entrer|Valider/ }).last().click();
  await expect(page).toHaveURL(/\/jouer\/dessin\//, { timeout: 20_000 });
  return page;
}

test('une partie complète : répartition par le communicant, dessin, révélation, rotation', async ({ page, browser }) => {
  test.setTimeout(180_000);
  await login(page, 'formateur@demo.happi.test');
  await page.goto('/jeux/dessin');
  await page.getByRole('radio', { name: /^2 joueurs/ }).click();
  await page.getByRole('radio', { name: /^Facile/ }).click();
  await page.getByLabel('Nombre de manches').selectOption('2');
  await page.getByRole('button', { name: 'Créer la partie' }).click();
  await expect(page).toHaveURL(/\/jeux\/dessin\/partie\//, { timeout: 20_000 });
  const gameId = page.url().split('/').pop()!;
  const code = (await page.getByLabel(/Code de la partie/).first().textContent())!.replace(/\s/g, '');
  expect(code).toMatch(/^[A-Z2-9]{6}$/);

  const alice = await player(browser, 'participant@demo.happi.test', code);
  const bob = await player(browser, 'lucas@demo.happi.test', code);
  await expect(page.getByText('Joueurs (2 sur 2)')).toBeVisible({ timeout: 20_000 });

  // Premier communicant : le premier arrivé (choix par défaut de l'animateur).
  await page.getByRole('button', { name: 'Lancer la partie' }).click();
  await expect(alice.getByRole('heading', { name: 'Qui dessine quelle couleur ?' })).toBeVisible({ timeout: 20_000 });
  await expect(bob.getByRole('heading', { name: 'Le communicant répartit les couleurs' })).toBeVisible({ timeout: 20_000 });

  // Confidentialité : l'API ne livre pas l'image au dessinateur.
  const forBob = await bob.request.get(`/api/jeux/dessin/games/${gameId}`);
  expect(forBob.status()).toBe(200);
  const bobView = (await forBob.json()) as { game: { round: { imageId?: string } } };
  expect(bobView.game.round.imageId).toBeUndefined();
  const forAlice = (await (await alice.request.get(`/api/jeux/dessin/games/${gameId}`)).json()) as { game: { round: { imageId?: string } } };
  expect(forAlice.game.round.imageId).toBeTruthy();

  await alice.getByRole('button', { name: 'Valider et lancer le dessin' }).click();
  const sheet = bob.getByRole('img', { name: 'Feuille de dessin' });
  await expect(sheet).toBeVisible({ timeout: 20_000 });
  const box = (await sheet.boundingBox())!;
  await bob.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.3);
  await bob.mouse.down();
  for (let i = 1; i <= 8; i += 1) await bob.mouse.move(box.x + box.width * (0.2 + i * 0.05), box.y + box.height * 0.4);
  await bob.mouse.up();
  await bob.getByRole('button', { name: 'J’ai terminé mon dessin' }).click();

  // Le seul dessinateur a terminé : révélation pour tous.
  await expect(page.getByRole('button', { name: 'Côte à côte' })).toBeVisible({ timeout: 30_000 });
  await expect(alice.getByRole('heading', { name: 'Révélation' })).toBeVisible({ timeout: 20_000 });
  await expect(bob.getByRole('heading', { name: 'Révélation' })).toBeVisible({ timeout: 20_000 });
  const revealed = (await (await bob.request.get(`/api/jeux/dessin/games/${gameId}`)).json()) as { game: { round: { imageId?: string; strokes?: Record<string, unknown[]> } } };
  expect(revealed.game.round.imageId).toBeTruthy();
  expect(Object.values(revealed.game.round.strokes ?? {}).flat().length).toBeGreaterThan(0);

  // Indicateurs : visibles de l'animateur seulement.
  const asPlayer = (await (await bob.request.get(`/api/jeux/dessin/games/${gameId}`)).json()) as { game: { kpis?: unknown } };
  expect(asPlayer.game.kpis).toBeUndefined();

  // Manche 2 : le rôle de communicant passe au joueur suivant.
  await page.getByRole('button', { name: /Manche suivante/ }).click();
  await expect(bob.getByRole('heading', { name: 'Qui dessine quelle couleur ?' })).toBeVisible({ timeout: 20_000 });
  await expect(alice.getByRole('heading', { name: 'Le communicant répartit les couleurs' })).toBeVisible({ timeout: 20_000 });
  // Secours de l'animateur : répartition automatique.
  await page.getByRole('button', { name: 'Répartir automatiquement et lancer' }).click();
  await expect(alice.getByRole('img', { name: 'Feuille de dessin' })).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: /Terminer le dessin et révéler/ }).click();
  await page.getByRole('button', { name: /Terminer la partie/ }).click();
  await expect(page.getByRole('heading', { name: 'Partie terminée' })).toBeVisible({ timeout: 20_000 });
  await expect(alice.getByRole('heading', { name: 'Partie terminée' })).toBeVisible({ timeout: 20_000 });
});

test('l’état d’une partie n’est lisible ni par un inconnu ni sans connexion', async ({ page, browser }) => {
  await login(page, 'formateur@demo.happi.test');
  const created = await page.request.post('/api/jeux/dessin/games', {
    data: { maxPlayers: 2, difficulty: 'facile', durationSec: 180, questionMode: 'libre', rounds: 1 },
    headers: { origin: new URL(page.url()).origin },
  });
  expect(created.status()).toBe(200);
  const { gameId } = (await created.json()) as { gameId: string };
  const anonymous = await browser.newContext();
  expect([307, 401]).toContain((await anonymous.request.get(`/api/jeux/dessin/games/${gameId}`, { maxRedirects: 0 })).status());
  await anonymous.close();
  const other = await browser.newContext();
  const stranger = await other.newPage();
  await login(stranger, 'lucas@demo.happi.test');
  expect((await stranger.request.get(`/api/jeux/dessin/games/${gameId}`)).status()).toBe(404);
  await other.close();
});
