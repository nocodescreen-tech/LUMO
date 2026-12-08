import { webcrypto } from 'node:crypto';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, afterEach, expect, test, vi } from 'vitest';

const fixture = vi.hoisted(() => ({
  actor: 7,
  get: vi.fn(),
  post: vi.fn(),
}));
vi.mock('../api/axios', () => ({ default: { get: fixture.get, post: fixture.post } }));
vi.mock('../store/useAuthStore', () => ({ useAuthStore: { getState: () => ({ user: { id: fixture.actor } }) } }));

const storage = 'lumo-financial:7:sale.create';
const sale = { montantTotal: 50, clientInfo: { nom: 'Client recette', email: 'recette@example.test' } };
const operation = () => import('../api/financialOperation');

beforeEach(() => {
  fixture.actor = 7;
  fixture.get.mockReset();
  fixture.post.mockReset();
  sessionStorage.clear();
  vi.stubGlobal('crypto', webcrypto);
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test('connecting late does not create an offline sale or put it in a queue', async () => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  const { postFinancial } = await operation();
  await expect(postFinancial('/sales', sale, 'sale.create')).rejects.toThrow('Connexion nécessaire');
  expect(fixture.post).not.toHaveBeenCalled();
  expect(sessionStorage.getItem(storage)).toBeNull();
});

test('after a lost reply and a same-tab reload, the mobile notice checks without re-posting', async () => {
  fixture.post.mockRejectedValueOnce(new Error('network'));
  const { postFinancial } = await operation();
  await expect(postFinancial('/sales', sale, 'sale.create')).rejects.toThrow('network');
  const persisted = sessionStorage.getItem(storage)!;
  const { key } = JSON.parse(persisted);
  expect(Object.keys(JSON.parse(persisted)).sort()).toEqual(['hash', 'key']);
  expect(persisted).not.toContain('recette@example.test');
  vi.resetModules();
  const { hasPendingSale } = await operation();
  expect(hasPendingSale(7)).toBe(true);
  expect(hasPendingSale(8)).toBe(false);
  fixture.get.mockResolvedValueOnce({ data: { data: { committed: true, resourceId: 42 } } });
  const { default: PendingSaleNotice } = await import('../pages/PendingSaleNotice');
  render(<PendingSaleNotice language="fr" />);
  fireEvent.click(screen.getByRole('button', { name: 'Vérifier la dernière vente' }));
  expect(await screen.findByText(/Vente enregistrée \(#42\)/)).toBeVisible();
  expect(fixture.get).toHaveBeenCalledWith('/finance/operations/sale.create/' + key);
  expect(fixture.post).toHaveBeenCalledTimes(1);
  // Safe retry of identical details must still reuse the operation ID.
  expect(sessionStorage.getItem(storage)).toBe(persisted);
  fixture.post.mockResolvedValueOnce({ data: { success: true, data: { id: 42 } } });
  const reloaded = await operation();
  await reloaded.postFinancial('/sales', sale, 'sale.create');
  expect(fixture.post.mock.calls.map(c => c[1].operationId)).toEqual([key, key]);
  expect(sessionStorage.getItem(storage)).toBeNull();
});

test('a missing receipt or an offline check does not release the pending operation', async () => {
  sessionStorage.setItem(storage, JSON.stringify({ key: 'staged-operation', hash: 'digest' }));
  const { verifyPendingSale } = await operation();
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  expect(await verifyPendingSale()).toEqual({ state: 'offline' });
  expect(fixture.get).not.toHaveBeenCalled();
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
  fixture.get.mockResolvedValueOnce({ data: { data: { committed: false } } });
  expect(await verifyPendingSale()).toEqual({ state: 'unconfirmed' });
  expect(fixture.post).not.toHaveBeenCalled();
  expect(sessionStorage.getItem(storage)).not.toBeNull();
});
