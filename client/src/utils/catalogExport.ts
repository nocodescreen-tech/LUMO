import type {ReportColumn} from './reportPDF';
import {reportNumber} from './styledWorkbook';

export type CatalogRow = {
  id:number; nom:string; categorie?:string|null; codeBarre?:string|null;
  family?:string|null; unite?:string|null; stock:number|string; stockAlerte?:number|null;
  prix?:number|string|null; prixAchat?:number|string|null; devise?:string|null;
};
export const catalogColumns=(fr:boolean,includeCost:boolean):ReportColumn[]=>[
 {key:'id',label:fr?'Réf.':'Ref.'},{key:'nom',label:fr?'Produit':'Product'},
 {key:'codeBarre',label:fr?'Code-barres':'Barcode'},{key:'categorie',label:fr?'Catégorie':'Category'},
 {key:'family',label:fr?'Famille POS':'POS family'},
 {key:'stock',label:'Stock',align:'right'},{key:'unite',label:fr?'Unité':'Unit'},
 {key:'stockAlerte',label:fr?'Seuil':'Threshold',align:'right'},
 {key:'prix',label:fr?'Vente':'Sale price',align:'right'},
 ...(includeCost?[{key:'prixAchat',label:fr?'Achat':'Cost price',align:'right' as const}]:[]),
 {key:'devise',label:fr?'Devise':'Currency'},
];
export const catalogLine=(row:CatalogRow,includeCost:boolean)=>[
 row.id,row.nom,row.codeBarre==null?null:String(row.codeBarre),row.categorie,row.family,
 reportNumber(row.stock),row.unite,reportNumber(row.stockAlerte??5),reportNumber(row.prix),
 ...(includeCost?[reportNumber(row.prixAchat)]:[]),
 row.devise==='FC'?'CDF':row.devise==='USD'||row.devise==='CDF'?row.devise:null,
];
