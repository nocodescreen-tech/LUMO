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
test('preserves legacy product behavior and does not invent quote attributes',()=>{
 expect(saleVariantSelection(legacy,{})).toBeNull();
 expect(saleVariantSelection(grouped,{},true)).toEqual({name:'HP Pavilion 7',metadata:null});
});
