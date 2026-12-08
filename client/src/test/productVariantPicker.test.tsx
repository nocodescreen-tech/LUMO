import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {afterEach,expect,test,vi} from 'vitest';
import ProductVariantPicker from '../components/common/ProductVariantPicker';
import {useCartStore} from '../store/useCartStore';
import {variantCartKey} from '../utils/productVariants';
vi.mock('../hooks/useTranslation',()=>({useTranslation:()=>({language:'fr'})}));
const product={id:7,stock:3,nom:'HP Pavilion 7',variantes:[{nom:'RAM',valeur:'3 Go, 8 Go'},{nom:'CPU',valeur:'Intel Core i5'},{nom:'GPU',valeur:'Intel UHD, NVIDIA GTX 1650'}],metadata:{posVariantMode:'options'}};
afterEach(()=>{cleanup();useCartStore.getState().clearCart();});
test('requires a selection in every group and retains only the selected values',()=>{
 const onAdd=vi.fn();
 render(<ProductVariantPicker product={product} language="fr" price="100 USD" remaining={3} onAdd={onAdd} onClose={()=>{}}/>);
 const add=screen.getByRole('button',{name:'Ajouter au panier'});
 expect(add).toBeDisabled();
 for(const option of ['3 Go','Intel Core i5','Intel UHD','NVIDIA GTX 1650']) fireEvent.click(screen.getByRole('radio',{name:option}));
 expect(screen.getByRole('radio',{name:'Intel UHD'})).not.toBeChecked();
 fireEvent.click(add);
 expect(onAdd).toHaveBeenCalledWith([{nom:'RAM',valeur:'3 Go'},{nom:'CPU',valeur:'Intel Core i5'},{nom:'GPU',valeur:'NVIDIA GTX 1650'}]);
});
test('shows saved configurations as separate options and does not auto-add one',()=>{
 const onAdd=vi.fn(), saved={nom:'HP Pavilion 7',variantes:[{nom:'Pack A',valeur:'RAM : 3 Go, CPU : Intel'},{nom:'Pack B',valeur:'RAM : 8 Go, GPU : NVIDIA'}]};
 render(<ProductVariantPicker product={saved} language="fr" price="100 USD" remaining={3} onAdd={onAdd} onClose={()=>{}}/>);
 expect(screen.getByRole('button',{name:'Ajouter au panier'})).toBeDisabled();
 fireEvent.click(screen.getByRole('radio',{name:/Pack B/}));
 fireEvent.click(screen.getByRole('button',{name:'Ajouter au panier'}));
 expect(onAdd).toHaveBeenCalledWith([saved.variantes[1]]);
});
test('same options in a different order merge, but two RAM choices stay separate',()=>{
 const first=[{nom:'RAM',valeur:'3 Go'},{nom:'CPU',valeur:'Intel Core i5'}];
 const other=[{nom:'RAM',valeur:'8 Go'},first[1]];
 expect(variantCartKey(7,first)).toBe(variantCartKey(7,[...first].reverse()));
 const cart=useCartStore.getState();
 for(const choices of [first,[...first].reverse(),other]) cart.addToCart(product,'USD',2500,choices);
 expect(useCartStore.getState().cart.map(item=>[item.quantite,item.selectedVariantes?.[0].valeur])).toEqual([[2,'3 Go'],[1,'8 Go']]);
});
