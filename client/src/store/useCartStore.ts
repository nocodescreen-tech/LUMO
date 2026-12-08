import { variantCartKey, variantMode, type VariantMode } from '../utils/productVariants';
import { create } from 'zustand';
import { normalizeAmount } from '../utils/currencyHelpers';

interface CartItem {
  id: number;
  nom: string;
  prix: number;           // normalized price in global currency
  prixOriginal: number;   // original price as stored in DB
  deviseOriginal: string; // original currency of the product
  quantite: number;
  image?: string;
  prixAchat?: number;
  serialTracked?: boolean;
  serialInput?: string;
  variantMode?: VariantMode;
  selectedVariantes?: { nom: string; valeur: string }[];
  cartId: string; // composite key: id + variant values string
}

interface CartState {
  cart: CartItem[];
  addToCart: (product: any, globalCurrency?: string, exchangeRate?: number, selectedVariantes?: { nom: string; valeur: string }[]) => void;
  removeFromCart: (cartId: string) => void;
  updateQuantity: (cartId: string, qte: number) => void;
  clearCart: () => void;
  setSerialInput: (cartId:string,value:string)=>void;
  getTotal: () => number;
}

// Convert a price between currencies using the admin exchange rate
const normalize = (price: number, fromDevise: string, toDevise: string, rate: number): number => {
  if (!fromDevise || fromDevise === toDevise) return price;
  if (fromDevise !== toDevise) return normalizeAmount(price, fromDevise, toDevise, rate);
  
  
  
  // USD <-> EUR treated as 1:1
  return price;
};

export const useCartStore = create<CartState>((set, get) => ({
  cart: [],
  addToCart: (product, globalCurrency = 'CDF', exchangeRate = 2250, selectedVariantes = []) => {
    const { cart } = get();
    const available=Number(product.stock);
    if(Number.isFinite(available)&&cart.filter(i=>i.id===product.id).reduce((sum,i)=>sum+i.quantite,0)>=available)return;
    const rawPrice = product.prixVente ?? product.prix ?? 0;
    const productDevise = product.devise || globalCurrency;
    const normalizedPrice = normalize(rawPrice, productDevise, globalCurrency, exchangeRate);

    const cartId = variantCartKey(product.id, selectedVariantes);

    const existing = cart.find(item => item.cartId === cartId);
    if (existing) {
      set({
        cart: cart.map(item => item.cartId === cartId ? { ...item, quantite: item.quantite + 1 } : item)
      });
    } else {
      set({ cart: [...cart, {
        id: product.id,
        nom: product.nom,
        prix: normalizedPrice,
        prixOriginal: rawPrice,
        deviseOriginal: productDevise,
        quantite: 1,
        image: product.image,
        prixAchat: product.prixAchat || 0,
        serialTracked:product.serialTracked===true,serialInput:'',
        selectedVariantes,
        variantMode: variantMode(product),
        cartId
      }] });
    }
  },
  removeFromCart: (cartId) => {
    set({ cart: get().cart.filter(item => item.cartId !== cartId) });
  },
  updateQuantity: (cartId, qte) => {
    if(!Number.isSafeInteger(qte)||qte<1)return;
    set({ cart: get().cart.map(item => item.cartId === cartId ? { ...item, quantite: qte } : item) });
  },
  setSerialInput:(cartId,value)=>set({cart:get().cart.map(item=>item.cartId===cartId?{...item,serialInput:value}:item)}),
  clearCart: () => set({ cart: [] }),
  getTotal: () => {
    return get().cart.reduce((acc, item) => {
      return acc + (item.prix * item.quantite);
    }, 0);
  }
}));
