import {expect,test} from 'vitest';
import {indexPosCatalog,searchPosCatalog} from '../utils/posCatalogSearch';

const index = indexPosCatalog([
  {nom:'HP Pavilion 7',codeBarre:'00123',categorie:'Électronique',metadata:{posVariantMode:'options'},variantes:[
    {nom:'RAM',valeur:'3 Go, 8 Go'},{nom:'CPU',valeur:'Intel Core i5'},{nom:'GPU',valeur:'GTX 1650'},
  ]},
  {nom:'Autre PC',categorie:'Électronique',variantes:[
    {nom:'Pop',valeur:'RAM 8 Go, GPU Intel UHD'},
    {nom:'Pro',valeur:'RAM 18 Go, GPU GTX 1650'},
  ]},
  {nom:'Café moulu',categorie:'Épicerie'},
]);
const names=(query:string)=>searchPosCatalog(index,query).map(p=>p.nom);

test('finds catalog specs, mixed case, missing accents, GB/Go and exact barcode zeros',()=>{
  expect(names('gTx 1650 8gb')).toEqual(['HP Pavilion 7']);
  expect(names('RAM 8 Go CPU intel')).toEqual(['HP Pavilion 7']);
  expect(names('00123')).toEqual(['HP Pavilion 7']);
  expect(names('cafe epicerie')).toEqual(['Café moulu']);
  expect(names('18 Go')).toEqual(['Autre PC']);
  expect(names('28 Go')).toEqual([]);
});
test('does not combine a CPU/GPU or capacity from different stored configurations',()=>{
  expect(names('Autre GTX 8 Go')).toEqual([]);
  expect(names('Autre GTX 18 Go')).toEqual(['Autre PC']);
  expect(names('Autre UHD 8 Go')).toEqual(['Autre PC']);
});
test('keeps the empty catalog order and permits ordinary partial name search',()=>{
  expect(names('')).toEqual(['HP Pavilion 7','Autre PC','Café moulu']);
  expect(names('Pav')).toEqual(['HP Pavilion 7']);
});
