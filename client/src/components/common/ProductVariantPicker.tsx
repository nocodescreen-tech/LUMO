import {useId, useState} from 'react';
import {Check, Layers, Package} from 'lucide-react';
import Modal from './Modal';
import {variantGroups, variantMode, variantRows, type VariantChoice, type VariantSource} from '../../utils/productVariants';

type Props = {
  product: VariantSource & {nom: string; image?: string; description?: string};
  language: string;
  price: string;
  remaining: number;
  onClose: () => void;
  onAdd: (choices: VariantChoice[]) => void;
};

export default function ProductVariantPicker({product, language, price, remaining, onClose, onAdd}: Props) {
  const fr = language !== 'en';
  const groupId = useId();
  const grouped = variantMode(product) === 'options';
  const rows = variantRows(product);
  const groups = variantGroups(rows);
  const [picked, setPicked] = useState(new Map<string, string>());
  const [configuration, setConfiguration] = useState<number | null>(null);
  const selected = grouped
    ? groups.flatMap(({nom}) => picked.has(nom) ? [{nom, valeur: picked.get(nom)!}] : [])
    : configuration === null || !rows[configuration] ? [] : [rows[configuration]];
  const ready = selected.length > 0 && (!grouped || selected.length === groups.length) && remaining > 0;

  return <Modal isOpen onClose={onClose} title={fr ? 'Choisir la configuration' : 'Choose a configuration'} subtitle={product.nom} icon={Layers} maxWidth="560px">
    <div className="pos-variant-picker">
      <div className="pos-variant-product">
        <div className="pos-variant-photo">{product.image ? <img src={product.image} alt="" /> : <Package aria-hidden="true" size={23} />}</div>
        <div><strong>{price}</strong><small>{fr ? 'Stock total de l’article' : 'Total product stock'} : {remaining}</small></div>
      </div>
      {grouped ? groups.map(({nom, options}, index) => <fieldset className="pos-variant-field" key={nom}>
        <legend>{nom}</legend>
        <div className="pos-variant-options">{options.map(value => <label className="pos-variant-choice" key={value}>
          <input type="radio" name={groupId+index} value={value} checked={picked.get(nom) === value}
            onChange={() => setPicked(previous => new Map(previous).set(nom,value))} />
          <span>{value}</span>
        </label>)}</div>
      </fieldset>) : <fieldset className="pos-variant-field">
        <legend>{fr ? 'Configurations enregistrées' : 'Saved configurations'}</legend>
        <div className="pos-variant-presets">{rows.map((row, i) => <label className="pos-variant-choice" key={JSON.stringify(row)+i}>
          <input type="radio" name={groupId} checked={configuration === i} onChange={() => setConfiguration(i)} />
          <span><strong>{row.nom}</strong><small>{row.valeur}</small></span>
        </label>)}</div>
      </fieldset>}
      {product.description && <details><summary>{fr ? 'Fiche technique' : 'Product details'}</summary><p>{product.description}</p></details>}
      <div className="pos-variant-footer">
        <p aria-live="polite">{ready ? selected.map(row => grouped ? `${row.nom} : ${row.valeur}` : row.nom).join(' · ')
          : remaining <= 0 ? (fr ? 'Stock épuisé' : 'Out of stock')
          : grouped ? (fr ? `${selected.length}/${groups.length} caractéristiques choisies` : `${selected.length}/${groups.length} attributes selected`)
          : (fr ? 'Sélectionne une configuration.' : 'Select a configuration.')}</p>
        <button type="button" className="btn-premium primary" disabled={!ready} onClick={() => ready && onAdd(selected)}>
          <Check size={17} aria-hidden="true" /> {fr ? 'Ajouter au panier' : 'Add to cart'}
        </button>
      </div>
    </div>
  </Modal>;
}
