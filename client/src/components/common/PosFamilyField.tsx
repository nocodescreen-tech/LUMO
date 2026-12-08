import {useId} from 'react';

export default function PosFamilyField({value,options,language,onChange}:{value:string;options:string[];language:string;onChange:(value:string)=>void}){
  const id=useId(),fr=language!=='en';
  return <div className="ic-pos-family-field">
    <label htmlFor={id}>{fr?'Famille en caisse (facultatif)':'Checkout family (optional)'}</label>
    <input id={id} type="text" value={value} maxLength={80} list={id+'-families'} aria-describedby={id+'-hint'}
      onChange={e=>onChange(e.target.value)} placeholder={fr?'Ex. HP Pavilion 7':'E.g. HP Pavilion 7'} />
    <datalist id={id+'-families'}>{options.map(label=><option key={label} value={label}/>)}</datalist>
    <small id={id+'-hint'}>{fr?'Réutilise la même famille sur des fiches distinctes pour les regrouper en caisse. Donne à chaque fiche un nom distinctif, son prix, son stock et son code-barres. Laisse vide pour une fiche autonome.':'Use the same family on separate products to group them at checkout. Give each product a distinct name, price, stock and barcode. Leave empty for a standalone product.'}</small>
  </div>;
}
