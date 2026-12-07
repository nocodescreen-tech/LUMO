// Explicitly require an isolated DB. These HTTP tests create business records.
if (process.env.DB_NAME_TEST !== 'lumo_checkout_test' ||
    !['127.0.0.1', 'localhost'].includes(process.env.DB_HOST) || process.env.DATABASE_URL) {
    describe.skip('Checkout accounting (requires local lumo_checkout_test database)', () => {
        test('isolated PostgreSQL fixture', () => {});
    });
} else {
const request = require('supertest');
const { randomUUID } = require('node:crypto');
const { sequelize } = require('../config/database');
const { User, Product, Client, Sale } = require('../models');
const app = require('../server');
const generateToken = require('../utils/generateToken');

const api = request(app);
const auth = (user) => `Bearer ${generateToken(user.id).accessToken}`;
const get = (user, path) => api.get(`/api${path}`).set('Authorization', auth(user));
const post = (user, path, body) => api.post(`/api${path}`).set('Authorization', auth(user)).send(body);
const createOwner = (currency) => User.create({
    nom: `Caisse ${currency}`, email: `${randomUUID()}@lumo.test`, motDePasse: 'TestOnly#1234',
    isVerified: true, isAdminValidated: true, role: 'admin', lastActivity: new Date(),
    entreprise: { nom: 'Boutique de test', devise: currency }, preferences: { exchangeRate: 2500 }
});
const item = (product, price, q = 1) => ({ id: product.id, nom: product.nom, prix: price, quantite: q });
const amount = (obj, field) => Number(obj[field]);

beforeAll(async () => { await sequelize.sync(); });
afterAll(async () => { await sequelize.close(); });

test('cash, credit, refund, reports and a counted zero balance agree across USD/CDF', async () => {
    const owner = await createOwner('USD');
    const product = await Product.create({ userId: owner.id, nom: 'Article CDF', prix: 25000, prixAchat: 10000, devise: 'CDF', stock: 8 });
    const client = await Client.create({ nom: 'Client test', telephone: '0001', userId: owner.id });
    const opens = await Promise.all([post(owner, '/cash/open', { openingBalance: 15 }), post(owner, '/cash/open', { openingBalance: 80 })]);
    expect(opens.map(r => r.status).sort()).toEqual([200, 201]);
    expect(opens[0].body.data.id).toEqual(opens[1].body.data.id);
    const opening = amount(opens[0].body.data, 'openingBalance');
    const cash = await post(owner, '/sales', {
        devise: 'CDF', devisePaiement: 'USD', montantRecu: 15, montantTotal: 25000, tauxChange: 2500,
        methodePaiement: 'Espèces', items: [item(product, 25000)]
    });
    expect(cash.status).toBe(201);
    expect(cash.body.data).toMatchObject({ montantTotal: 25000, devise: 'CDF', devisePaiement: 'USD', montantRecu: 15, profitNet: 6 });
    expect(cash.body.data.articles[0]).toMatchObject({ totalLigneCDF: 25000, totalLigneUSD: 10 });

    const creditPayload = { devise: 'USD', montantTotal: 10, methodePaiement: 'Crédit', items: [item(product, 10)] };
    expect((await post(owner, '/sales', creditPayload)).status).toBe(400);
    const credit = await post(owner, '/sales', { ...creditPayload, clientId: client.id });
    expect(credit.status).toBe(201);
    expect(credit.body.data).toMatchObject({ montantRecu: 0, statut: 'Dette' });
    expect(amount(await client.reload(), 'detteTotale')).toBe(10);
    expect((await product.reload()).stock).toBe(6);

    expect((await get(owner, '/cash/current')).body).toMatchObject({ currency: 'USD', totalSales: 20, cashSales: 10, expectedBalance: opening + 10 });
    // Reproduce an old row where a USD amount was incorrectly stored under totalLigneCDF.
    const legacy = await Sale.findByPk(credit.body.data.id);
    await legacy.update({ articles: legacy.articles.map(line => ({ ...line, totalLigneCDF: 10 })) });
    const before = await get(owner, '/stats/analytics');
    expect(before.status).toBe(200);
    expect(before.body.data.totals).toMatchObject({ revenue: 50000, profit: 30000 });
    expect(before.body.data.topProducts[0]).toMatchObject({ revenu: 50000, quantite: 2 });
    expect((await post(owner, `/sales/${credit.body.data.id}/refund`, {})).status).toBe(200);
    expect((await post(owner, `/sales/${credit.body.data.id}/refund`, {})).status).toBe(400);
    expect(amount(await client.reload(), 'detteTotale')).toBe(0);
    expect((await product.reload()).stock).toBe(7);
    const after = await get(owner, '/stats/analytics');
    expect(after.body.data.totals.revenue).toBe(25000);
    const close = await post(owner, '/cash/close', { closingBalance: 0 });
    expect(close.status).toBe(200);
    expect(close.body).toMatchObject({ totalSales: 10, expectedBalance: opening + 10 });
    expect(amount(close.body, 'closingBalance')).toBe(0);
    expect((await get(owner, '/cash/current')).body).toBeNull();
});

test('wrong owner, underpayment, stale price/rate and simultaneous attempts cannot corrupt stock or cash', async () => {
    const owner = await createOwner('CDF');
    const outsider = await createOwner('USD');
    const own = await Product.create({ userId: owner.id, nom: 'Article USD', prix: 10, prixAchat: 2, devise: 'USD', stock: 2 });
    const foreign = await Product.create({ userId: outsider.id, nom: 'Autre article', prix: 10, devise: 'USD', stock: 15 });
    const foreignClient = await Client.create({ userId: outsider.id, nom: 'Autre client' });
    expect((await post(owner, '/cash/open', { openingBalance: 100 })).status).toBe(201);
    const data = { devise: 'USD', tauxChange: 2500, montantRecu: 10, montantTotal: 10, methodePaiement: 'Cash', items: [item(own, 10)] };
    expect((await post(owner, '/sales', { ...data, items: [item(foreign, 10)] })).status).toBe(404);
    expect((await post(owner, '/sales', { ...data, clientId: foreignClient.id })).status).toBe(404);
    expect((await post(owner, '/sales', { ...data, montantRecu: 9 })).status).toBe(400);
    expect((await post(owner, '/sales', { ...data, items: [item(own, 1)], montantTotal: 1 })).status).toBe(409);
    expect((await post(owner, '/sales', { ...data, tauxChange: 2300 })).status).toBe(409);
    expect((await post(owner, '/sales', { ...data, items: [item(own, 10, 2), item(own, 10)], montantTotal: 30, montantRecu: 30 })).status).toBe(409);
    expect((await own.reload()).stock).toBe(2);
    expect((await foreign.reload()).stock).toBe(15);
    expect((await get(owner, '/cash/current')).body.expectedBalance).toBe(100);
    const full = { ...data, items: [item(own, 10, 2)], montantTotal: 20, montantRecu: 20 };
    const results = await Promise.all([post(owner, '/sales', full), post(owner, '/sales', full)]);
    expect(results.map(r => r.status).sort()).toEqual([201, 409]);
    expect((await own.reload()).stock).toBe(0);
    expect(await Sale.count({ where: { userId: owner.id } })).toBe(1);
    expect((await get(owner, '/cash/current')).body).toMatchObject({ currency: 'CDF', expectedBalance: 50100, totalSales: 50000 });
});

test('cash reconciles the currency actually tendered, including cent rounding', async () => {
    const owner = await createOwner('CDF');
    const product = await Product.create({ userId: owner.id, nom: 'Article arrondi', prix: 2526, devise: 'CDF', stock: 4 });
    await post(owner, '/cash/open', { openingBalance: 1000 });
    const result = await post(owner, '/sales', {
        devise: 'CDF', devisePaiement: 'USD', montantTotal: 2526, montantRecu: 2,
        tauxChange: 2500, methodePaiement: 'Espèces', items: [item(product, 2526)],
    });
    expect(result.status).toBe(201);
    expect((await get(owner, '/cash/current')).body).toMatchObject({
        totalSales: 2526, cashSales: 2525, expectedBalance: 3525,
    });
    const close = await post(owner, '/cash/close', { closingBalance: 3525 });
    expect(close.body.expectedBalance).toBe(3525);
});

}
