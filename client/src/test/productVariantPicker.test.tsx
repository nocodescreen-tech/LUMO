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

const oldChoices=[{nom:'RAM',valeur:'3 Go'},{nom:'CPU',valeur:'Intel Core i5'},{nom:'GPU',valeur:'Intel UHD'}];
const newChoices=[{...oldChoices[0],valeur:'8 Go'},...oldChoices.slice(1)];
test('edit restores existing choices and allows changes even with no unreserved stock',()=>{
 const onAdd=vi.fn();
 render(<ProductVariantPicker product={product} language="fr" price="100 USD" remaining={0}
  edit={{choices:oldChoices,quantity:3}} onAdd={onAdd} onClose={()=>{}}/>);
 expect(screen.getByRole('radio',{name:'3 Go'})).toBeChecked();
 expect(screen.getByText(/Quantité sur cette ligne : 3/)).toBeInTheDocument();
 fireEvent.click(screen.getByRole('radio',{name:'8 Go'}));
 fireEvent.click(screen.getByRole('button',{name:'Enregistrer le choix'}));
 expect(onAdd).toHaveBeenCalledWith(newChoices);
});
test('edit does not accept old choices missing from the refreshed catalog',()=>{
 const onAdd=vi.fn();
 render(<ProductVariantPicker product={{...product,variantes:[newChoices[0],...oldChoices.slice(1)]}}
  language="fr" price="100 USD" remaining={0} edit={{choices:oldChoices,quantity:1}} onAdd={onAdd} onClose={()=>{}}/>);
 expect(screen.getByRole('button',{name:'Enregistrer le choix'})).toBeDisabled();
});
test('merges matching configurations without changing total, serials on destination, or other lines',()=>{
 const {addToCart,editConfiguration,setSerialInput,getTotal}=useCartStore.getState();
 const serialProduct={...product,serialTracked:true,prixVente:100,devise:'USD'};
 addToCart(serialProduct,'USD',2500,oldChoices);
 addToCart(serialProduct,'USD',2500,oldChoices);
 addToCart(serialProduct,'USD',2500,newChoices);
 addToCart({id:8,nom:'Autre article',stock:1,prixVente:40,devise:'USD'},'USD',2500);
 const total=getTotal(), oldId=variantCartKey(7,oldChoices), newId=variantCartKey(7,newChoices);
 setSerialInput(newId,'SERIAL-PRESERVED');
 expect(editConfiguration(oldId,serialProduct,newChoices)).toBe('saved');
 expect(getTotal()).toBe(total);
 expect(useCartStore.getState().cart).toMatchObject([
  {id:7,cartId:newId,quantite:3,selectedVariantes:newChoices,serialInput:'SERIAL-PRESERVED'},
  {id:8,quantite:1},
 ]);
});
test('refuses stale, incomplete, and serial-linked edits without mutating the original cart',()=>{
 const {addToCart,editConfiguration,setSerialInput}=useCartStore.getState();
 addToCart({...product,serialTracked:true},'USD',2500,oldChoices);
 const id=variantCartKey(7,oldChoices), initial=useCartStore.getState().cart;
 expect(editConfiguration('stale',product,newChoices)).toBe('missing');
 expect(editConfiguration(id,product,[newChoices[0]])).toBe('unavailable');
 expect(editConfiguration(id,product,[{nom:'RAM',valeur:'64 Go'},...oldChoices.slice(1)])).toBe('unavailable');
 expect(useCartStore.getState().cart).toBe(initial);
 setSerialInput(id,'KEEP-THIS');
 const withSerial=useCartStore.getState().cart;
 expect(editConfiguration(id,product,newChoices)).toBe('serials');
 expect(useCartStore.getState().cart).toBe(withSerial);
});
test('does not silently merge identical options at different prices',()=>{
 const {addToCart,editConfiguration}=useCartStore.getState();
 addToCart({...product,prixVente:100},'USD',2500,oldChoices);
 addToCart({...product,prixVente:110},'USD',2500,newChoices);
 const initial=useCartStore.getState().cart;
 expect(editConfiguration(variantCartKey(7,oldChoices),product,newChoices)).toBe('price');
 expect(useCartStore.getState().cart).toBe(initial);
});
