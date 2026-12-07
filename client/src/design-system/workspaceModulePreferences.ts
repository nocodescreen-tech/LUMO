export function moduleEnabled(plan:string[]|null|undefined,key:string) {
  // Existing deployments keep the former routes until an owner configures a plan.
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
};
