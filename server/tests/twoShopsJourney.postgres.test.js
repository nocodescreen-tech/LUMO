const express = require('express');
const request = require('supertest');
const {sequelize} = require('../config/database');
const {User, Product, CashSession, Sale} = require('../models');
const errorHandler = require('../middleware/errorHandler');
const generateToken = require('../utils/generateToken');

const suite = process.env.LUMO_RUN_INTEGRATION === '1' ? describe : describe.skip;
suite('Two-store commercial journey (isolated PostgreSQL)', () => {
    const app = express();
    app.use(express.json());
    app.use(require('cookie-parser')());
    // Same REST route modules as deployment, with no external provider or background worker.
    const routes = express.Router();
    for (const [prefix, filename] of Object.entries({
        cash:'cashRoutes', purchases:'purchaseRoutes', fournisseurs:'fournisseurRoutes',
        sales:'SaleRoutes', finance:'financeRoutes', activites:'activiteRoutes',
    })) routes.use('/' + prefix, require('../routes/' + filename));
    app.use('/api/v1', routes);
    app.use(errorHandler);

    beforeAll(async () => {
        if (process.env.DB_NAME_TEST !== 'lumo_commercial_test' || process.env.DB_HOST !== '127.0.0.1' || process.env.DATABASE_URL) {
            throw new Error('Dedicated local test DB required');
        }
        await sequelize.sync({force:true});
        await require('../migrations/run')();
    }, 45000);
    afterAll(async () => { await sequelize.close(); });

    test('provisions a separate Bar demo once without changing an existing general tenant', async () => {
        const {ensureBarDemoIdentity}=require('../scripts/start-render-pilot.cjs');
        const {initialize,profilePlan}=require('../utils/workspaceModules');
        const password='FixtureOnlyBarPasswordNeverForDeployment!';
        const general=await User.create({nom:'Général fictif',email:'demo@lumo.example.com',motDePasse:'FixtureOnlyGeneralPassword123!',
            role:'admin',typeActivite:'Boutique',isVerified:true,isAdminValidated:true,preferences:{pilotPreview:true}});
        const product=await Product.create({nom:'Stock général fixture',prix:100,prixAchat:50,devise:'CDF',stock:7,userId:general.id});
        const before=general.toJSON();
        const id=await ensureBarDemoIdentity(sequelize,User,password,initialize);
        expect(id).not.toBe(general.id);
        const bar=await User.findByPk(id);
        expect(bar.typeActivite).toBe('bar');
        expect(bar.parentId).toBeNull();
        expect(await bar.matchMotDePasse(password)).toBe(true);
        expect((await profilePlan(bar)).enabled).toContain('pos');
        expect(await Product.count({where:{userId:id}})).toBe(0);
        expect(await ensureBarDemoIdentity(sequelize,User,password,initialize)).toBe(id);
        await expect(ensureBarDemoIdentity(sequelize,User,'OtherFixturePassword123!',initialize)).rejects.toMatchObject({pilotCode:'PILOT_BAR_IDENTITY'});
        expect(await User.count({where:{email:'demo-bar@lumo.example.com'}})).toBe(1);
        expect((await general.reload()).toJSON()).toEqual(before);
        expect(Number((await product.reload()).stock)).toBe(7);
        // The immutable DB trigger remains effective for both owners.
        await expect(sequelize.query(`UPDATE "Users" SET "typeActivite"='bar' WHERE id=:id`,{replacements:{id:general.id}})).rejects.toThrow();
        expect((await general.reload()).typeActivite).toBe('Boutique');
    });

    async function makeShop(spec) {
        const sessionId = 'journey-session-' + spec.code;
        const name = 'Boutique fictive ' + spec.code;
        const owner = await User.create({
            nom:name, email:spec.code + '@journey.example.invalid', motDePasse:'IsolatedTestPassword123!',
            isVerified:true, isAdminValidated:true, role:'admin', activeSessions:[{sessionId}],
            entreprise:{nom:name,devise:spec.base}, preferences:{exchangeRate:spec.rate},
        });
        const product = await Product.create({
            nom:'Article fictif commun', codeBarre:'FIX-' + spec.code,
            prix:spec.unitSale, prixAchat:spec.unitPurchase, devise:spec.input, stock:3, userId:owner.id,
        });
        const auth = 'Bearer ' + generateToken(owner.id,sessionId).accessToken;
        const call = (method,path,body) => {
            const r = request(app)[method]('/api/v1' + path).set('Authorization',auth);
            return body===undefined?r:r.send(body);
        };
        const supplierResult = await call('post','/fournisseurs',{nom:'Fournisseur fictif '+spec.code});
        expect(supplierResult.status).toBe(201);
        const supplier=supplierResult.body.data;
        const opened = await call('post','/cash/open',{openingBalance:spec.opening});
        expect(opened.status).toBe(201);
        return {...spec, owner, product, call, supplier, session:opened.body.data};
    }

    const purchase = (shop,supplierId) => ({
        numeroFacture:shop.reference, fournisseurId:supplierId, statut:'En attente',
        devise:shop.input, expectedExchangeRate:shop.rate,
        articles:[{id:shop.product.id,nom:shop.product.nom,quantite:2,prixAchat:shop.unitPurchase}],
        montantTotal:2*shop.unitPurchase,
    });
    const sale = (shop,key,product=shop.product) => ({
        items:[{id:product.id,nom:product.nom,quantite:1,prix:shop.unitSale}],
        montantTotal:shop.unitSale, devise:shop.input, methodePaiement:'Cash',operationId:key,
    });

    test('two authenticated shops close and reconcile independently after purchase, retry and refund', async () => {
        const A = await makeShop({code:'cdf',base:'CDF',input:'USD',rate:2500,unitPurchase:4,unitSale:10,opening:100000,cost:20000,proceeds:25000,close:105000,reference:'000111'});
        const B = await makeShop({code:'usd',base:'USD',input:'CDF',rate:2400,unitPurchase:9600,unitSale:24000,opening:80,cost:8,proceeds:10,close:82,reference:'000222'});
        const run = async (shop,other) => {
            expect((await shop.call('post','/purchases',purchase(shop,other.supplier.id))).status).toBe(404);
            const p = await shop.call('post','/purchases',purchase(shop,shop.supplier.id));
            expect(p.status).toBe(201);
            const purchaseId = p.body.data.id;
            expect(Number((await shop.product.reload()).stock)).toBe(3);
            const received = await shop.call('put','/purchases/'+purchaseId,{statut:'Reçu'});
            expect(received.status).toBe(200);
            expect(Number((await shop.product.reload()).stock)).toBe(5);
            const paid = await shop.call('put','/purchases/'+purchaseId,{statut:'Payé'});
            expect(paid.status).toBe(200);
            expect(Number((await shop.product.reload()).stock)).toBe(5);
            expect((await shop.call('post','/sales',sale(shop,'journey-foreign-product',other.product))).status).toBe(404);

            const invalidPayment=await shop.call('post','/sales',{
                ...sale(shop,'journey-mismatched-tender'),devisePaiement:shop.base,montantRecu:shop.unitSale,
            });
            expect(invalidPayment.status).toBe(400);
            expect(Number((await shop.product.reload()).stock)).toBe(5);
            expect(await Sale.count({where:{userId:shop.owner.id}})).toBe(0);
            expect(Number((await shop.call('get','/cash/current')).body.expectedBalance)).toBe(shop.opening-shop.cost);

            const sameKey='journey-shared-sale-key';
            const writes=await Promise.all([shop.call('post','/sales',sale(shop,sameKey)),shop.call('post','/sales',sale(shop,sameKey))]);
            expect(writes.map(r=>r.status).sort()).toEqual([200,201]);
            const sold=writes.find(r=>r.status===201).body.data;
            expect(writes.find(r=>r.status===200).body.data.id).toBe(sold.id);
            expect(Number((await shop.product.reload()).stock)).toBe(4);
            const state=await shop.call('get','/finance/operations/sale.create/'+sameKey);
            expect(state.body.data).toMatchObject({committed:true,resourceId:sold.id});

            const second=await shop.call('post','/sales',sale(shop,'journey-second-sale-key'));
            expect(second.status).toBe(201);
            expect(Number((await shop.product.reload()).stock)).toBe(3);
            const refundId=second.body.data.id;
            const refundBody={operationId:'journey-shared-refund-key',reason:'Retour fictif recette'};
            for(let i=0;i<2;i++){
                expect((await shop.call('post','/sales/'+refundId+'/refund',refundBody)).status).toBe(200);
            }
            expect(Number((await shop.product.reload()).stock)).toBe(4);
            const open=await shop.call('get','/cash/current');
            expect(open.status).toBe(200);
            expect(open.body.currency).toBe(shop.base);
            expect(Number(open.body.totalSales)).toBe(shop.proceeds);
            expect(Number(open.body.totalExpenses)).toBe(shop.cost);
            expect(Number(open.body.expectedBalance)).toBe(shop.close);
            expect((await shop.call('post','/cash/close',{sessionId:other.session.id,closingBalance:shop.close})).status).toBe(409);
            expect((await shop.call('post','/cash/close',{sessionId:shop.session.id,closingBalance:shop.close+1})).status).toBe(400);
            const closed=await shop.call('post','/cash/close',{sessionId:shop.session.id,closingBalance:shop.close});
            expect(closed.status).toBe(200);
            expect(closed.body.status).toBe('CLOSED');
            expect(Number(closed.body.closingBalance)).toBe(shop.close);
            expect((await shop.call('get','/cash/current')).body).toBeNull();

            // A subsequent FX setting must neither change the reported rate nor rewrite posted sales.
            const readSales=()=>Sale.findAll({where:{userId:shop.owner.id},order:[['id','ASC']],raw:true});
            const posted=await readSales();
            await shop.owner.update({preferences:{...shop.owner.preferences,exchangeRate:shop.rate+123}});
            expect(Number((await shop.owner.reload()).preferences.exchangeRate)).toBe(shop.rate+123);
            const purchaseExport=await shop.call('get','/purchases/export');
            expect(purchaseExport.status).toBe(200);
            expect(purchaseExport.body.data.rows.map(r=>[r.id,r.numeroFacture,r.devise,Number(r.tauxChange)])).toEqual([[purchaseId,shop.reference,shop.input,shop.rate]]);
            const salesExport=await shop.call('get','/sales/export');
            expect(salesExport.status).toBe(200);
            expect(salesExport.body.data.rows.map(r=>[r.id,r.devise,r.statut,Number(r.tauxChange)])).toEqual([
                [refundId,shop.input,'Remboursée',shop.rate],[sold.id,shop.input,'Complétée',shop.rate],
            ]);
            expect(await readSales()).toEqual(posted);
            const ledger=await shop.call('get','/finance/journal?scope=all');
            expect(ledger.status).toBe(200);
            const rows=ledger.body.data.rows;
            expect(rows).toHaveLength(8);
            expect(rows.every(row=>row.userId===shop.owner.id&&row.currency===shop.base)).toBe(true);
            const cashNet=rows.reduce((sum,row)=>sum+Number(row.amount)*((row.debitAccount==='CASH'?1:0)-(row.creditAccount==='CASH'?1:0)),0);
            expect(shop.opening+cashNet).toBe(shop.close);
            expect(rows.filter(r=>r.event==='REFUND_SALE')).toHaveLength(1);
            return {sold:sold.id,purchaseId,refundId};
        };
        const [a,b]=await Promise.all([run(A,B),run(B,A)]);
        expect(a.sold).not.toBe(b.sold);
        expect((await A.call('post','/sales/'+b.refundId+'/refund',{reason:'Autre boutique fictive'})).status).toBe(404);
        expect((await B.call('put','/purchases/'+a.purchaseId,{statut:'Reçu'})).status).toBe(404);
        for(const shop of [A,B]) {
            const row=await CashSession.findByPk(shop.session.id);
            expect(row.status).toBe('CLOSED');
            expect(Number(row.closingBalance)).toBe(shop.close);
            const journal=await shop.call('get','/activites?searchTerm=Fermeture');
            expect(journal.status).toBe(200);
            expect(journal.body.data.activities.map(activity=>activity.description)).toEqual(['Fermeture de caisse #'+shop.session.id]);
        }
    }, 45000);

    test('preserves a reported cash count of zero separately from the expected balance', async () => {
        const shop=await makeShop({code:'zero-count',base:'CDF',input:'CDF',rate:2500,unitPurchase:4000,unitSale:7500,opening:2500,reference:'000333'});
        const input={sessionId:shop.session.id,branchKey:0};
        const reason='Comptage fictif : caisse vide';
        expect((await shop.call('post','/cash/close',{...input,closingBalance:'',note:reason})).status).toBe(400);
        expect((await shop.call('post','/cash/close',{...input,closingBalance:0})).status).toBe(400);
        const open=await shop.call('get','/cash/current');
        expect(open.status).toBe(200);
        expect(open.body.status).toBe('OPEN');
        expect(Number(open.body.expectedBalance)).toBe(shop.opening);

        const closed=await shop.call('post','/cash/close',{...input,closingBalance:0,note:reason});
        expect(closed.status).toBe(200);
        expect(closed.body.status).toBe('CLOSED');
        expect(closed.body.closingBalance).not.toBeNull();
        expect(Number(closed.body.closingBalance)).toBe(0);
        expect(Number(closed.body.expectedBalance)).toBe(shop.opening);
        const saved=await CashSession.findByPk(shop.session.id);
        expect(saved.closingBalance).not.toBeNull();
        expect(Number(saved.closingBalance)).toBe(0);
        expect(Number(saved.expectedBalance)).toBe(shop.opening);
        expect(saved.note).toBe(reason);
        expect((await shop.call('get','/cash/current')).body).toBeNull();
    }, 15000);
});
