import {Upload} from 'lucide-react';
import Modal from './Modal';

export type ProductImportLine={line:number;name:string;barcode:string;code:string;field?:string;price?:number;currency?:string;stock?:number};
export type ProductImportPreview={token:string;rows:ProductImportLine[]};

const fields:Record<string,[string,string]>={
 nom:['Nom','Name'],prix:['Prix de vente','Sale price'],prixAchat:['Prix d’achat','Purchase cost'],
 stock:['Stock (nombre entier)','Stock (whole number)'],devise:['Devise (CDF ou USD)','Currency (CDF or USD)'],
 categorie:['Catégorie','Category'],codeBarre:['Code-barres','Barcode'],description:['Description','Description'],
 metadata:['Caractéristiques','Specifications'],
};
export default function ProductImportReview({preview,filename,selection,onSelection,busy,error,onRefresh,onConfirm,onClose,fr}:{
 preview:ProductImportPreview;filename:string;selection:number[];onSelection:(lines:number[])=>void;
 busy:boolean;error:string;onRefresh:()=>void;onConfirm:()=>void;onClose:()=>void;fr:boolean;
}){
 const L=(a:string,b:string)=>fr?a:b;
 const eligible=preview.rows.filter(r=>r.code==='ready');
 const chosen=new Set(selection);
 const shown=preview.rows;
 const reason=(row:ProductImportLine)=>({
  ready:L('Prêt à créer','Ready to create'),
  exists:L('Existe déjà : conservé','Already exists: kept'),
  duplicate:L('Référence répétée dans le fichier','Duplicate reference in the file'),
  ambiguous_name:L('Nom partagé : indiquez un code-barres','Shared name: enter a barcode'),
  barcode_as_number:L('Code-barres numérique : saisissez-le en texte','Numeric barcode: enter it as text'),
  invalid_metadata:L('Caractéristiques invalides','Invalid specifications'),
  invalid:L('Champ invalide : ','Invalid field: ')+(fields[row.field||'']?.[fr?0:1]||L('ligne','row')),
 }[row.code]||L('Ligne non importable','Row cannot be imported'));
 return <Modal isOpen onClose={busy?()=>{}:onClose} title={L('Aperçu de l’import Excel','Preview Excel import')}
  subtitle={L('Seules les lignes cochées seront créées. Aucun produit existant ne sera modifié.','Only selected rows will be created. Existing products will not change.')}
  icon={Upload} maxWidth="720px">
    <section className="ic-import-review" aria-label={L('Lignes à importer','Rows to import')} aria-busy={busy}>
      <div className="ic-import-summary">
        <strong>{filename}</strong>
        <div aria-live="polite">{selection.length} {L('sélectionnée(s)','selected')} · {eligible.length} {L('prête(s)','ready')} · {shown.length-eligible.length} {L('à ignorer ou corriger','to skip or fix')}</div>
      </div>
      <button className="btn-premium secondary" type="button" disabled={busy||!eligible.length}
       onClick={()=>onSelection(selection.length===eligible.length?[]:eligible.map(r=>r.line))}>
        {selection.length===eligible.length?L('Tout décocher','Unselect all'):L('Tout cocher','Select all')}
      </button>
      <ol className="ic-import-rows">
       {shown.map(row=><li key={row.line}>
        <label>
          {row.code==='ready'&&<input type="checkbox" aria-label={L('Importer la ligne ','Import row ')+row.line} checked={chosen.has(row.line)} disabled={busy}
            onChange={e=>onSelection(e.target.checked?[...selection,row.line]:selection.filter(x=>x!==row.line))}/>}
          <span><strong>{row.name||L('Produit sans nom','Unnamed product')}</strong>
          <small>{L('Ligne','Row')} {row.line}{row.barcode?' · '+row.barcode:''}</small>
          {row.price!=null&&<small>{row.price.toLocaleString(fr?'fr-FR':'en-US')} {row.currency} · {L('Stock initial','Opening stock')} : {row.stock}</small>}</span>
        </label>
        <span className="ic-import-status" data-ready={row.code==='ready'}>{reason(row)}</span>
       </li>)}
      </ol>
      {error&&<div className="ic-import-error" role="alert">{error}</div>}
      <footer>
        <button className="btn-premium secondary" type="button" disabled={busy} onClick={onClose}>{L('Annuler','Cancel')}</button>
        {error&&<button className="btn-premium secondary" type="button" disabled={busy} onClick={onRefresh}>{L('Recharger l’aperçu','Refresh preview')}</button>}
        <button className="btn-premium primary" type="button" disabled={busy||!selection.length||!!error} onClick={onConfirm}>
          {busy?L('En cours…','Working…'):L('Créer','Create')+' '+selection.length+' '+L('produit(s)','product(s)')}
        </button>
      </footer>
    </section>
  </Modal>;
}
