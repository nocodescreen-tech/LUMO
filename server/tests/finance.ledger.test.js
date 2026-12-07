const isolated = process.env.DB_NAME_TEST === 'lumo_checkout_test' &&
  ['127.0.0.1', 'localhost'].includes(process.env.DB_HOST) && !process.env.DATABASE_URL;
if (!isolated) {
  describe.skip('Finance (requires local lumo_checkout_test database)', () => {
    test('isolated PostgreSQL fixture', () => {});
  });
} else {
  const request = require('supertest');
  const { randomUUID } = require('node:crypto');
  const { sequelize } = require('../config/database');
  const { migrateFinance } = require('../scripts/migrate-finance');
  const { User, Product, Client, Sale, FinanceEntry } = require('../models');
  const app = require('../server');
  const generateToken = require('../utils/generateToken');
  const api = request(app);
  const auth = user => `Bearer ${generateToken(user.id).accessToken}`;
  const get = (user, path) => api.get(`/api${path}`).set('Authorization', auth(user));
  const post = (user, path, body) => api.post(`/api${path}`).set('Authorization', auth(user)).send(body);
  const account = (role = 'admin', parentId = null, permissions = []) => User.create({
    nom: 'Test journal', email: `${randomUUID()}@lumo.test`, motDePasse: 'TestOnly#4321',
    role, parentId, permissions, isVerified: true, isAdminValidated: true, lastActivity: new Date(),
    entreprise: { nom: 'Boutique test', devise: 'USD' }, preferences: { exchangeRate: 2500 }
  });
  beforeAll(async () => {
    await migrateFinance();
    await migrateFinance(); // migration may be retried safely
    await sequelize.sync();
  });
  afterAll(async () => { await sequelize.close(); });

  test('50 USD on credit, 75,000 CDF settlement and no second sale', async () => {
    const owner = await account();
    const outsider = await account();
    const withoutRight = await account('vendeur', owner.id);
    const client = await Client.create({ userId: owner.id, nom: 'Client CDF', telephone: '0001' });
    const product = await Product.create({ userId: owner.id, nom: 'Produit USD', prix: 50, devise: 'USD', stock: 4 });
    const opened = await post(owner, '/cash/open', { openingBalance: 100 });
    expect(opened.status).toBe(201);
    const sale = await post(owner, '/sales', { methodePaiement: 'Crédit', clientId: client.id,
      montantTotal: 50, devise: 'USD', items: [{ id: product.id, nom: product.nom, prix: 50, quantite: 1 }] });
    expect(sale.status).toBe(201);
    const path = `/clients/${client.id}/regler`;
    const payload = { montant: 75000, requestKey: randomUUID(), currency: 'CDF', method: 'CASH',
      saleId: sale.body.data.id, amountExpected: 30, reference: 'T-100' };
    expect((await post(withoutRight, path, payload)).status).toBe(403);
    expect((await post(outsider, path, { ...payload, method: 'BANK' })).status).toBe(404);
    const pair = await Promise.all([post(owner, path, payload), post(owner, path, payload)]);
    expect(pair.map(r => r.status).sort()).toEqual([200, 201]);
    expect(pair[0].body.data.id).toBe(pair[1].body.data.id);
    expect(pair[0].body.data).toMatchObject({ amount: '75000.00', baseAmount: '30.00', balanceAfter: '20.00', currency: 'CDF', baseCurrency: 'USD' });
    expect((await post(owner, path, { ...payload, montant: 75001 })).status).toBe(409);
    expect((await post(owner, path, { ...payload, requestKey: randomUUID() })).status).toBe(409);
    expect(await Sale.count({ where: { userId: owner.id } })).toBe(1);
    expect(await FinanceEntry.count({ where: { userId: owner.id } })).toBe(1);
    expect(Number((await client.reload()).detteTotale)).toBe(20);
    const journal = await get(owner, '/cash/journal');
    expect(journal.body.data.entries).toHaveLength(1);
    expect(journal.body.data.entries[0]).not.toHaveProperty('fingerprint');
    expect((await get(owner, `/clients/${client.id}/payments`)).body.data.entries).toHaveLength(1);
    expect((await get(outsider, `/clients/${client.id}/payments`)).body.data.entries).toHaveLength(0);
    expect((await get(owner, '/cash/current')).body).toMatchObject({ expectedBalance: 130, cashSales: 0, totalSales: 50, additionalCash: 30 });
    expect((await post(owner, `/sales/${sale.body.data.id}/refund`, {})).status).toBe(409);
    expect((await post(owner, '/cash/close', { closingBalance: 130 })).body.expectedBalance).toBe(130);
    expect((await post(owner, path, payload)).status).toBe(200); // safe replay even after closure
    const reversal = { reason: 'Erreur de règlement', requestKey: randomUUID() };
    const reversalPath = `/cash/journal/${pair[0].body.data.id}/reverse`;
    expect((await post(withoutRight, reversalPath, reversal)).status).toBe(403);
    expect((await post(outsider, reversalPath, reversal)).status).toBe(404);
    expect((await post(owner, reversalPath, reversal)).status).toBe(409);
    await post(owner, '/cash/open', { openingBalance: 80 });
    const corrected = await post(owner, reversalPath, reversal);
    expect(corrected.status).toBe(201);
    expect(corrected.body.data).toMatchObject({ reversalForId: pair[0].body.data.id, balanceAfter: '50.00' });
    expect((await post(owner, reversalPath, reversal)).status).toBe(200);
    expect((await post(owner, reversalPath, { ...reversal, requestKey: randomUUID() })).status).toBe(409);
    expect((await get(owner, '/cash/current')).body).toMatchObject({ expectedBalance: 50, totalSales: 0 });
    expect(await Sale.count({ where: { userId: owner.id } })).toBe(1);
    expect(await FinanceEntry.count({ where: { userId: owner.id } })).toBe(2);
    expect(Number((await client.reload()).detteTotale)).toBe(50);
    const old = (await get(owner, '/cash/history')).body.data.find(row => row.id === opened.body.data.id);
    expect(Number(old.expectedBalance)).toBe(130);

  });

  test('separates cash expenses, bank expenses, deposits and withdrawals', async () => {
    const owner = await account();
    const expense = { amount: 5, currency: 'USD', method: 'CASH', label: 'Livraison', category: 'Transport' };
    expect((await post(owner, '/expenses', { ...expense, requestKey: randomUUID() })).status).toBe(409);
    expect((await post(owner, '/cash/open', { openingBalance: 100 })).status).toBe(201);
    expect((await post(owner, '/expenses', { ...expense, requestKey: randomUUID() })).status).toBe(201);
    expect((await post(owner, '/expenses', { ...expense, method: 'BANK', requestKey: randomUUID() })).status).toBe(201);
    expect((await post(owner, '/cash/movements', { amount: 10, currency: 'USD', kind: 'CASH_IN', method: 'CASH', label: 'Apport', requestKey: randomUUID() })).status).toBe(201);
    expect((await post(owner, '/cash/movements', { amount: 2, currency: 'USD', kind: 'CASH_OUT', method: 'CASH', label: 'Retrait', requestKey: randomUUID() })).status).toBe(201);
    expect((await get(owner, '/cash/current')).body).toMatchObject({ expectedBalance: 103, totalExpenses: 5, additionalCash: 10, withdrawnCash: 2, totalSales: 0 });
    const expenses = (await get(owner, '/expenses?limit=1')).body.data;
    expect(expenses.entries).toHaveLength(1);
    expect(expenses.nextBefore).toBeTruthy();
    expect((await get(owner, `/expenses?limit=1&before=${expenses.nextBefore}`)).body.data.entries).toHaveLength(1);
    expect((await post(owner, '/cash/close', { closingBalance: 103 })).body).toMatchObject({ expectedBalance: 103, totalExpenses: 5 });
  });
}
