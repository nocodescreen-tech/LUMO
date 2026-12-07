import React from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';
import { useTranslation } from '../hooks/useTranslation';
export function LoadFailure({onRetry,compact=false,title,description}:{onRetry:()=>void|Promise<void>;compact?:boolean;title?:string;description?:string}) {
 const {language}=useTranslation();
 const Heading=compact?'h3':'h2';
 return <section className={'lumo-error-state'+(compact?' lumo-error-compact':'')} role="alert">
 <AlertCircle size={compact?21:30} aria-hidden="true" style={{color:'var(--danger)'}}/>
 <Heading>{title??(language==='fr'?'Impossible de charger les données':'Unable to load data')}</Heading>
 <p>{description??(language==='fr'?'Les données ne sont pas disponibles. Vérifiez votre connexion ou vos autorisations, puis réessayez.':'Data is unavailable. Check your connection or permissions and try again.')}</p>
 <button type="button" className="btn-premium primary" onClick={()=>{void onRetry()}}><RefreshCw size={16}/>{language==='fr'?'Réessayer':'Retry'}</button>
 </section>;
}
