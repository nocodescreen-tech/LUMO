export function moduleEnabled(plan:string[]|null|undefined,key:string) {
  // Bar is a business type, never an optional module or a legacy flag.
  if(key==='bar')return false;
  return !Array.isArray(plan)||plan.includes(key);
}
const overrides=new Set(['analytics','barcode','suppliers','ai']);
export function effectiveFlags(prefs:string[]|undefined|null,plan:string[]|undefined|null) {
  const legacy=Array.isArray(prefs)?prefs:[];
  return !Array.isArray(plan) ? [...new Set(legacy)] :
    [...new Set([...legacy.filter(x=>!overrides.has(x)),...plan.filter(x=>overrides.has(x))])];
}
export const workspaceRoutes:Record<string,string> = {
  '/pos':'pos','/purchases':'purchases','/fournisseurs':'suppliers','/documents':'documents','/stats':'analytics',
  '/crm':'crm','/budgets':'budgets','/expense-approvals':'expenseApprovals','/accounting':'accounting',
  '/receivables':'receivables','/treasury':'treasury','/hr':'hr','/staff-assignments':'staffAssignments','/leave':'leave','/payroll':'payroll',
};

export function workspaceRouteEnabled(plan:string[]|null|undefined,path:string){
 const module=workspaceRoutes[path.split(/[?#]/,1)[0]];
 return !module||moduleEnabled(plan,module);
}

export const isBarBusiness=(type:string|null|undefined)=>type==='bar';
