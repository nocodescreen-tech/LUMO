jest.mock('../config/database',()=>({sequelize:{transaction:jest.fn()}}));
jest.mock('../models',()=>({GlobalSetting:{findOne:jest.fn(),create:jest.fn()},User:{findByPk:jest.fn()},CashSession:{findOne:jest.fn()},BarTicket:{findOne:jest.fn()},BarBottle:{findOne:jest.fn()}}));
const {sequelize}=require('../config/database');
const {GlobalSetting,User,CashSession,BarTicket,BarBottle}=require('../models');
const svc=require('../utils/workspaceModules');
const tx={LOCK:{UPDATE:'UPDATE'}};
beforeEach(()=>{
 jest.resetAllMocks();
 sequelize.transaction.mockImplementation(fn=>fn(tx));
 User.findByPk.mockResolvedValue({id:11,role:'admin',parentId:null,preferences:{}});
 GlobalSetting.findOne.mockResolvedValue(null);
 CashSession.findOne.mockResolvedValue(null);
 BarTicket.findOne.mockResolvedValue(null);
 BarBottle.findOne.mockResolvedValue(null);
});
test('close dependencies on enable, block disable and preserve unrelated modules',()=>{
 expect(svc.resolvePlan(['purchases'],'barcode',true)).toEqual({enabled:['pos','barcode','purchases'],added:['pos','barcode']});
 expect(svc.resolvePlan(['pos','barcode','purchases'],'pos',false)).toEqual({error:'MODULE_REQUIRED',blockers:['barcode']});
 expect(svc.resolvePlan(['pos','purchases'],'pos',false)).toEqual({enabled:['purchases'],added:[]});
 expect(svc.resolvePlan([],'ai',true).enabled).toEqual(['analytics','ai']);
 expect(svc.resolvePlan([],'sales',false).error).toBe('INVALID_MODULE');
});
test('pre-existing workspaces keep their previously visible module defaults',()=>{
 expect(svc.legacy({enabledModules:['cash','barcode']})).toMatchObject({revision:0,configured:false,enabled:expect.arrayContaining(['pos','barcode','purchases','documents','treasury','hr','leave'])});
});
test('owner scope, revision, and atomic persistence are enforced',async()=>{
 const result=await svc.change(11,{id:'ai',enabled:true,revision:0});
 expect(result.plan.revision).toBe(1);
 expect(result.added).toEqual(['analytics','ai']);
 expect(GlobalSetting.create).toHaveBeenCalledWith({key:'workspace_modules_v1:11',value:JSON.stringify({...result.plan,catalogVersion:2})},{transaction:tx});
 GlobalSetting.findOne.mockResolvedValue({value:JSON.stringify({...result.plan,catalogVersion:2})});
 expect((await svc.change(11,{id:'ai',enabled:false,revision:0})).error).toBe('MODULE_PLAN_CHANGED');
 expect(GlobalSetting.findOne).toHaveBeenLastCalledWith(expect.objectContaining({where:{key:'workspace_modules_v1:11'}}));
 User.findByPk.mockResolvedValue({id:12,role:'caissier',parentId:11});
 expect((await svc.change(12,{id:'ai',enabled:false,revision:1})).error).toBe('MODULE_OWNER_ONLY');
 expect(GlobalSetting.create).toHaveBeenCalledTimes(1);
});
test('does not remove POS from navigation while any register remains open',async()=>{
 CashSession.findOne.mockResolvedValueOnce({id:19});
 expect(await svc.change(11,{id:'pos',enabled:false,revision:0})).toEqual({error:'MODULE_OPEN_REGISTER'});
 expect(GlobalSetting.create).not.toHaveBeenCalled();
});

test('legacy configured plans keep business screens without undoing earlier POS choices',async()=>{
 GlobalSetting.findOne.mockResolvedValue({value:JSON.stringify({revision:4,enabled:['documents'],configured:true})});
 const first=await svc.configured(11);
 expect(first.enabled).toEqual(expect.arrayContaining(['crm','accounting','treasury','hr','leave','payroll']));
 expect(first.enabled).not.toContain('pos');
 GlobalSetting.findOne.mockResolvedValue({value:JSON.stringify({...first,catalogVersion:2,enabled:first.enabled.filter(x=>x!=='treasury')})});
 expect((await svc.configured(11)).enabled).not.toContain('treasury');
});
test('finance and HR module prerequisites are explicit',()=>{
 expect(svc.resolvePlan([],'treasury',true)).toEqual({enabled:['accounting','treasury'],added:['accounting','treasury']});
 expect(svc.resolvePlan(['accounting','treasury'],'accounting',false)).toEqual({error:'MODULE_REQUIRED',blockers:['treasury']});
 expect(svc.resolvePlan([],'payroll',true).enabled).toEqual(['hr','payroll']);
 expect(svc.resolvePlan(['hr','leave','payroll'],'hr',false)).toEqual({error:'MODULE_REQUIRED',blockers:['leave','payroll']});
});

test('new workspaces start with no optional modules enabled',async()=>{
 await svc.initialize(22,tx);
 const [saved,opts]=GlobalSetting.create.mock.calls[0];
 expect(saved.key).toBe('workspace_modules_v1:22');expect(JSON.parse(saved.value)).toEqual({revision:1,configured:true,catalogVersion:2,enabled:[]});
 expect(opts.transaction).toBe(tx);
 GlobalSetting.findOne.mockResolvedValue({value:saved.value});
 expect(await svc.configured(22)).toEqual({revision:1,configured:true,enabled:[]});
});

test('Bar is opt-in, activates POS and cannot be disabled with an open order',async()=>{expect(svc.legacy({}).enabled).not.toContain('bar');expect(svc.resolvePlan([],'bar',true).enabled).toEqual(['pos','bar']);BarTicket.findOne.mockResolvedValue({id:1});GlobalSetting.findOne.mockResolvedValue({value:JSON.stringify({revision:1,enabled:['bar','pos'],catalogVersion:2})});expect((await svc.change(11,{id:'bar',enabled:false,revision:1})).error).toBe('MODULE_OPEN_BAR_TICKET');});

test('Bar cannot be disabled when liquid remains in an open bottle',async()=>{BarBottle.findOne.mockResolvedValue({id:1});GlobalSetting.findOne.mockResolvedValue({value:JSON.stringify({revision:1,enabled:['bar','pos'],catalogVersion:2})});expect((await svc.change(11,{id:'bar',enabled:false,revision:1})).error).toBe('MODULE_OPEN_BAR_BOTTLE');});
