import {expect,test} from 'vitest';
import {resolvePosBarcode} from '../utils/posBarcode';
import {useCartStore} from '../store/useCartStore';

const withZeros={id:1,codeBarre:'00123',sku:'HP-00',reference:'R01'};
const noZeros={id:2,codeBarre:'123',sku:'HP-01'};
test('exact lookup preserves leading zeros and recognizes exact SKU or reference',()=>{
 expect(resolvePosBarcode([withZeros,noZeros],'\r00123\n').product).toBe(withZeros);
 expect(resolvePosBarcode([withZeros,noZeros],'123').product).toBe(noZeros);
 expect(resolvePosBarcode([withZeros,noZeros],'0123').product).toBeUndefined();
 expect(resolvePosBarcode([withZeros,noZeros],'001 23').product).toBeUndefined();
 expect(resolvePosBarcode([withZeros,noZeros],'HP-00').product).toBe(withZeros);
 expect(resolvePosBarcode([withZeros,noZeros],'R01').product).toBe(withZeros);
});
test('duplicate identifiers across products never choose a winner',()=>{
 expect(resolvePosBarcode([withZeros,{id:3,sku:'00123'}],'00123')).toMatchObject({ambiguous:true,product:undefined});
 expect(resolvePosBarcode([{...withZeros,sku:'00123'}],'00123')).toMatchObject({ambiguous:false,product:{id:1}});
});
test('adding returns true only when the cart grows',()=>{
 const {addToCart,clearCart}=useCartStore.getState();
 clearCart();
 const product={...withZeros,nom:'Test',stock:1,prixVente:1};
 expect(addToCart(product)).toBe(true);
 expect(addToCart(product)).toBe(false);
 expect(addToCart({...product,id:4,stock:undefined})).toBe(false);
 expect(useCartStore.getState().cart).toMatchObject([{id:1,quantite:1}]);
 clearCart();
});
