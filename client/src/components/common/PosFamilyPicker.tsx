import {Layers,Plus} from 'lucide-react';
import Modal from './Modal';
import {variantRows,type VariantSource} from '../../utils/productVariants';

type Sku = VariantSource & {id:number;nom:string;codeBarre?:string};
type Props<T extends Sku> = {
  name:string; products:T[]; language:string; price:(sku:T)=>string;
  remaining:(sku:T)=>number; onPick:(sku:T)=>void; onClose:()=>void;
};

export default function PosFamilyPicker<T extends Sku>({name,products,language,price,remaining,onPick,onClose}:Props<T>){
  const fr=language!=='en';
  return <Modal isOpen onClose={onClose} title={fr?'Choisir une référence':'Choose a product reference'} subtitle={name} icon={Layers} maxWidth="580px">
    <div className="pos-family-picker">
      <p>{fr?'Chaque référence a son propre prix, son propre stock et son code-barres.':'Each reference has its own price, stock and barcode.'}</p>
      <ul>
        {products.map(product=>{
          const count=remaining(product), options=variantRows(product);
          return <li key={product.id}>
            <button type="button" disabled={count<=0} onClick={()=>onPick(product)}>
              <span className="pos-family-ref">
                <strong>{product.nom}</strong>
                <small>{product.codeBarre || `#${product.id}`}</small>
                {options.length>0&&<small>{fr?'Options à choisir ensuite':'Choose options next'}</small>}
              </span>
              <span className="pos-family-price">
                <strong>{price(product)}</strong>
                <small>{count>0?(fr?`${count} en stock`:`${count} in stock`):(fr?'Épuisé':'Out of stock')}</small>
              </span>
              <Plus size={18} aria-hidden="true"/>
            </button>
          </li>;
        })}
      </ul>
    </div>
  </Modal>;
}
