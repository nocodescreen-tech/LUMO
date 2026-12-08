const {saleVariantSelection}=require('../utils/saleVariantSelection');
const legacy={nom:'HP Pavilion 7',variantes:[{nom:'RAM',valeur:'3 Go, 8 Go'},{nom:'CPU',valeur:'Core i5'}]};
const grouped={...legacy,metadata:{posVariantMode:'options'}};
test('validates each selected attribute against the catalog and snapshots exactly the chosen options',()=>{
 expect(saleVariantSelection(grouped,{selectedVariantes:[{nom:'cpu',valeur:'Core i5'},{nom:'RAM',valeur:'3 Go'}],metadata:{RAM:'8 Go'}})).toEqual({name:'HP Pavilion 7',metadata:{RAM:'3 Go',CPU:'Core i5'}});
});
test('rejects missing, duplicated or unavailable values',()=>{
 for(const selectedVariantes of [[],[{nom:'RAM',valeur:'3 Go'},{nom:'RAM',valeur:'8 Go'}],[{nom:'RAM',valeur:'16 Go'},{nom:'CPU',valeur:'Core i5'}]]) {
  expect(()=>saleVariantSelection(grouped,{selectedVariantes})).toThrow(/configuration/);
 }
});
test('uses catalogue values for a complete saved configuration, including legacy clients',()=>{
 const catalogue={...legacy,variantes:[{nom:'Pro',valeur:'RAM 8 Go, GPU Intel UHD'},{nom:'Max',valeur:'RAM 16 Go, GPU RTX'}]};
 const snapshot={name:'HP Pavilion 7 - Pro',metadata:{Pro:'RAM 8 Go, GPU Intel UHD'}};
 expect(saleVariantSelection(catalogue,{selectedVariantes:[{nom:' pro ',valeur:'RAM 8 Go, GPU Intel UHD'}]})).toEqual(snapshot);
 expect(saleVariantSelection(catalogue,{metadata:{Pro:'RAM 8 Go, GPU Intel UHD'}})).toEqual(snapshot);
 expect(()=>saleVariantSelection(catalogue,{selectedVariantes:[{nom:'Pro',valeur:'RAM 16 Go, GPU RTX'}]})).toThrow(/configuration/);
 expect(()=>saleVariantSelection(catalogue,{})).toThrow(/configuration/);
});
test('does not invent quote attributes or use arbitrary labels on unconfigured products',()=>{
 expect(saleVariantSelection({nom:'Cahier'},{nomAffiche:'Autre',metadata:{GPU:'Autre'}})).toEqual({name:'Cahier',metadata:null});
 expect(saleVariantSelection(legacy,{},true)).toEqual({name:'HP Pavilion 7',metadata:null});
 expect(saleVariantSelection(grouped,{},true)).toEqual({name:'HP Pavilion 7',metadata:null});
});
