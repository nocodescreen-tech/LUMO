const enabled = process.env.LUMO_STAGING_SMOKE === '1';
(enabled ? describe : describe.skip)('fresh staging database', () => {
  jest.setTimeout(90000);
  const request = require('supertest');
  const { sequelize } = require('../config/database');
  const { bootstrap } = require('../migrations/bootstrap-staging');
  const migrate = require('../migrations/run');

  afterAll(async () => sequelize.close());

  test('preflights without writing; serializes bootstrap; authenticates and posts a real sale', async () => {
    if (process.env.DB_HOST !== '127.0.0.1' || process.env.DB_NAME_TEST !== 'lumo_staging_ci' || process.env.DATABASE_URL) {
      throw new Error('Real staging test requires the local lumo_staging_ci fixture');
    }
    const expected = process.env.LUMO_STAGING_DATABASE;
    process.env.LUMO_STAGING_DATABASE = 'unknown_target';
    await expect(bootstrap()).rejects.toThrow(/Refus/);
    process.env.LUMO_STAGING_DATABASE = expected;
    const confirm = process.env.LUMO_STAGING_CONFIRM;
    delete process.env.LUMO_STAGING_CONFIRM;
    await expect(bootstrap({ apply: true })).rejects.toThrow(/confirmez/);
    process.env.LUMO_STAGING_CONFIRM = confirm;

    await expect(bootstrap()).resolves.toMatchObject({ applied: false });
    const [[{ count }]] = await sequelize.query("SELECT count(*)::int AS count FROM pg_tables WHERE schemaname='public'");
    expect(count).toBe(0);
    const concurrent = await Promise.allSettled([bootstrap({ apply: true }), bootstrap({ apply: true })]);
    expect(concurrent.map(r => r.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(concurrent.find(r => r.status === 'rejected').reason.message).toMatch(/non vide/);
    await migrate(); // ordinary migrations remain safely repeatable

    const { User, Product, Sale } = require('../models');
    const owner = await User.create({
      nom: 'Boutique de recette', email: 'staging@example.invalid', motDePasse: 'StageOnlyFixture#4840',
      role: 'admin', isVerified: true, isAdminValidated: true, activeSessions: [{ sessionId: 'staging-test' }],
      entreprise: { nom: 'Boutique de recette', devise: 'CDF' },
      preferences: { currency: 'CDF', exchangeRate: 2500 }
    });
    const p = await Product.create({ nom: 'Article test', userId: owner.id, prix: 10, prixAchat: 5, devise: 'USD', stock: 2 });
    const token = require('../utils/generateToken')(owner.id, 'staging-test').accessToken;
    const app = request(require('../server'));
    const post = (url, body) => app.post(url).set('Authorization', `Bearer ${token}`).send(body);
    expect((await app.get('/health')).body.database).toBe('CONNECTED');
    expect((await app.get('/api/auth/profile')).status).toBe(401);
    expect((await post('/api/cash/open', { openingBalance: 10000 })).status).toBe(201);
    const sale = await post('/api/sales', { items: [{ id: p.id, nom: p.nom, prix: 10, quantite: 1 }], montantTotal: 10,
      devise: 'USD', methodePaiement: 'Cash', operationId: 'staging-bootstrap-sale-01' });
    expect(sale.status).toBe(201);
    expect((await p.reload()).stock).toBe(1);
    expect(await Sale.count({ where: { userId: owner.id } })).toBe(1);
    const cash = await app.get('/api/cash/current').set('Authorization', `Bearer ${token}`);
    expect(cash.status).toBe(200);
    expect(Number(cash.body.expectedBalance)).toBe(35000);
    await expect(bootstrap({ apply: true })).rejects.toThrow(/non vide/);
    expect(await Sale.count({ where: { userId: owner.id } })).toBe(1);
  });
});
