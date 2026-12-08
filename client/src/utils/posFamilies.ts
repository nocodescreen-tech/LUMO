type FamilyProduct = {
  id:number; nom:string; image?:string; categorie?:string; codeBarre?:string;
  stock:number; metadata?:Record<string,unknown>|null;
};

export const familyName = (metadata?: Record<string,unknown>|null) => {
  const value = metadata?.posFamilyName;
  return typeof value === 'string' && !/[\u0000-\u001f\u007f]/u.test(value) ? value.trim().replace(/ +/g,' ').slice(0,80) : '';
};
export const familyKey = (metadata?:Record<string,unknown>|null) => familyName(metadata).normalize('NFC').toLowerCase();

export type CatalogCard<T> = {kind:'product';key:string;product:T}|{kind:'family';key:string;name:string;products:T[];matches:T[]};

export function groupPosCatalog<T extends FamilyProduct>(all:T[], matches:T[]):CatalogCard<T>[] {
  const families=new Map<string,T[]>();
  for (const product of all) {
    const key=familyKey(product.metadata);
    if (!key) continue;
    const family=families.get(key);
    if (family) family.push(product);
    else families.set(key,[product]);
  }
  const shown=new Map<string,Extract<CatalogCard<T>,{kind:'family'}>>();
  const result:CatalogCard<T>[]=[];
  for (const product of matches) {
    const key=familyKey(product.metadata);
    const products=families.get(key);
    if (!products) {
      result.push({kind:'product',key:'product:'+product.id,product});
      continue;
    }
    const existing=shown.get(key);
    if (existing) existing.matches.push(product);
    else {
      const row={kind:'family' as const,key:'family:'+key,name:familyName(products[0].metadata),products,matches:[product]};
      shown.set(key,row);
      result.push(row);
    }
  }
  return result;
}

export function availableUnits(product:{id:number;stock:number},cart:{id:number;quantite:number}[]){
  const onHand=Number(product.stock);
  if (!Number.isFinite(onHand)) return 0;
  return Math.max(0,onHand-cart.reduce((n,line)=>line.id===product.id?n+line.quantite:n,0));
}
