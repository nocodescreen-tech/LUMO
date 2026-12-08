import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {afterEach,expect,test,vi} from 'vitest';
import PosFamilyPicker from '../components/common/PosFamilyPicker';
import PosFamilyField from '../components/common/PosFamilyField';
import {availableUnits,groupPosCatalog} from '../utils/posFamilies';
import {indexPosCatalog,searchPosCatalog} from '../utils/posCatalogSearch';

vi.mock('../hooks/useTranslation',()=>({useTranslation:()=>({language:'fr'})}));
const a={id:1,nom:'Portable 3 Go Intel',stock:4,price:'180 USD',codeBarre:'0010',metadata:{posFamilyName:' HP  Pavilion 7 '}};
const b={id:2,nom:'Portable 8 Go GTX 1650',stock:1,price:'260 USD',codeBarre:'0020',metadata:{posFamilyName:'hp pavilion 7'}};
const separate={id:3,nom:'Clavier',stock:2,price:'15 USD'};
afterEach(cleanup);
test('groups references without altering product IDs and orders matches without losing siblings',()=>{
 const all=[a,b,separate];
 const index=indexPosCatalog(all);
 expect(searchPosCatalog(index,'hp pavilion 7')).toEqual([a,b]);
 expect(searchPosCatalog(index,'8gb GTX 1650')).toEqual([b]);
 expect(groupPosCatalog(all,[b,separate])).toEqual([
  {kind:'family',key:'family:hp pavilion 7',name:'HP Pavilion 7',products:[a,b],matches:[b]},
  {kind:'product',key:'product:3',product:separate},
 ]);
});
test('a SKU modal shows price and availability independently and never adds a disabled row',()=>{
 const onPick=vi.fn(),cart=[{id:b.id,quantite:1},{id:999,quantite:50}];
 expect(availableUnits(a,cart)).toBe(4);
 render(<PosFamilyPicker name="HP Pavilion 7" products={[a,b]} language="fr" price={row=>row.price}
  remaining={row=>availableUnits(row,cart)} onPick={onPick} onClose={()=>{}}/>);
 const rowA=screen.getByRole('button',{name:/3 Go.*0010.*180 USD.*4 en stock/});
 const rowB=screen.getByRole('button',{name:/8 Go.*0020.*260 USD.*Épuisé/});
 expect(rowB).toBeDisabled();
 fireEvent.click(rowB);expect(onPick).not.toHaveBeenCalled();
 fireEvent.click(rowA);expect(onPick).toHaveBeenCalledWith(a);
});
test('the optional family field can link and unlink a product without inventing a family',()=>{
 const commit=vi.fn();
 const r=render(<PosFamilyField value="" options={['HP Pavilion 7']} language="fr" onChange={commit}/>);
 const input=screen.getByRole('combobox',{name:'Famille en caisse (facultatif)'});
 expect(input).toHaveValue('');
 expect(r.container.querySelector('option')).toHaveValue('HP Pavilion 7');
 fireEvent.change(input,{target:{value:'HP Pavilion 7'}});
 expect(commit).toHaveBeenCalledWith('HP Pavilion 7');
 r.rerender(<PosFamilyField value="HP Pavilion 7" options={[]} language="fr" onChange={commit}/>);
 fireEvent.change(input,{target:{value:''}});
 expect(commit).toHaveBeenLastCalledWith('');
});
