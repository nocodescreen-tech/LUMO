import {useEffect,useId,useState} from 'react';
import {ArrowRight,Check,ListChecks} from 'lucide-react';
import {Link} from 'react-router-dom';
import {useAuthStore} from '../../store/useAuthStore';
import './setup-guide.css';

type Copy=readonly [string,string];
type Action={label:Copy;to:string}|{label:Copy;run:()=>void};
export type SetupStep={id:string;title:Copy;description?:Copy;done?:boolean;action?:Action};
type Props={title:Copy;description?:Copy;steps?:SetupStep[];action?:Action;hideForUser?:number;id?:string};

function readHidden(key:string|null){
 if(!key)return false;
 try{return localStorage.getItem(key)==='1'}catch{return false}
}
export default function SetupGuide({title,description,steps,action,hideForUser,id}:Props){
 const language=useAuthStore(s=>s.language),fr=language!=='en';
 const pick=(copy:Copy)=>copy[fr?0:1],heading=useId();
 const key=hideForUser&&id?'lumo.setup.hidden.v1:'+hideForUser+':'+id:null;
 const [hidden,setHidden]=useState(()=>readHidden(key));
 useEffect(()=>setHidden(readHidden(key)),[key]);
 function toggle(){
  const next=!hidden;
  try{if(key){if(next)localStorage.setItem(key,'1');else localStorage.removeItem(key)}}catch{/* optional local preference */}
  setHidden(next);
 }
 function renderAction(item:Action){
  const content=<>{pick(item.label)}<ArrowRight size={15} aria-hidden="true"/></>;
  return 'to' in item?<Link className="lumo-setup-action" to={item.to}>{content}</Link>:
    <button className="lumo-setup-action" type="button" onClick={item.run}>{content}</button>;
 }
 if(hidden)return <button className="lumo-setup-reopen" type="button" onClick={toggle}>{fr?'Afficher le guide de démarrage':'Show setup guide'}</button>;
 return <section className="lumo-setup-guide" data-setup={id} aria-labelledby={heading}>
  <header className="lumo-setup-heading"><span className="lumo-setup-icon"><ListChecks size={20} aria-hidden="true"/></span>
   <div><h2 id={heading}>{pick(title)}</h2>{description&&<p>{pick(description)}</p>}</div>
   {key&&<button type="button" className="lumo-setup-reopen" onClick={toggle}>{fr?'Masquer le guide':'Hide guide'}</button>}
  </header>
  {!!steps?.length&&<ol className="lumo-setup-steps">{steps.map((step,i)=><li key={step.id}>
   <span className="lumo-setup-number" data-complete={step.done===true} aria-hidden="true">{step.done?<Check size={15}/>:i+1}</span>
   <div><h3>{pick(step.title)}</h3>{step.description&&<p>{pick(step.description)}</p>}</div>
   {step.done?<span className="lumo-setup-done">{fr?'Fait':'Done'}</span>:step.action&&renderAction(step.action)}
  </li>)}</ol>}
  {action&&<div className="lumo-setup-next">{renderAction(action)}</div>}
 </section>;
}
