import React,{useEffect,useRef,useState} from 'react';
import {useAuthStore} from '../../store/useAuthStore';
export default function DashboardCharts({salesData=[],period='7d',responsive=false}:{salesData?:any[];period?:string;responsive?:boolean}){
 const {currency,language}=useAuthStore(),[index,setIndex]=useState<number|null>(null),locale=language==='en'?'en-GB':'fr-FR';
 const chartHost=useRef<HTMLDivElement>(null),[chartWidth,setChartWidth]=useState(660);
 const rows=salesData.map(d=>({date:new Date(d.period||d.date||d.createdAt),value:Number(d.convertedRevenue??d.convertedTotal??d.revenue??d.total)})).filter(d=>Number.isFinite(d.date.getTime())&&Number.isFinite(d.value)).sort((a,b)=>+a.date-+b.date);
 const hasRows=rows.length>0;
 useEffect(()=>{
  if(!responsive||!chartHost.current||typeof ResizeObserver==='undefined')return;
  const observer=new ResizeObserver(([entry])=>setChartWidth(Math.max(240,Math.round(entry.contentRect.width))));
  observer.observe(chartHost.current);
  return ()=>observer.disconnect();
 },[responsive,hasRows]);
 const label=(d:Date)=>d.toLocaleDateString(locale,{day:'2-digit',month:'short',timeZone:'UTC'});
 const format=(n:number)=>n.toLocaleString(locale,{maximumFractionDigits:currency==='CDF'?0:2});
 if(!hasRows)return <p className="dc-empty">{language==='en'?'No recorded data':'Aucune donnée enregistrée'}</p>;
 const lo=Math.min(0,...rows.map(v=>v.value)),hi=Math.max(0,...rows.map(v=>v.value)),span=hi-lo||1,w=responsive?chartWidth:660,h=220,left=responsive&&chartWidth<450?42:52,top=12,plot=180,step=(w-left-12)/rows.length,y=(v:number)=>top+(hi-v)/span*plot,zero=y(0),selected=index!==null&&index<rows.length?rows[index]:null;
 const labelCount=responsive ? Math.max(2,Math.min(7,Math.floor((w-left)/66))) : 7;
 const labelStride=Math.ceil(rows.length/labelCount);
 return <div ref={chartHost}><svg viewBox={'0 0 '+w+' '+h} role="img" aria-label={language==='en'?'Sales by UTC date':'Ventes par date UTC'} style={{width:'100%',height:'auto',display:'block'}}>
 {[0,.25,.5,.75,1].map(f=>{const v=hi-f*span,Y=y(v);return <g key={f}><line x1={left} x2={w-12} y1={Y} y2={Y} stroke="var(--border)"/><text x={left-6} y={Y+3} fill="var(--text-muted)" textAnchor="end" fontSize="10">{new Intl.NumberFormat(locale,{notation:'compact',maximumFractionDigits:1}).format(v)}</text></g>})}
 <line x1={left} x2={w-12} y1={zero} y2={zero} stroke="var(--text-muted)" opacity=".5"/>
 {rows.map((r,i)=>{const x=left+step*i;return <g key={i}><rect x={x+step*.18} y={Math.min(zero,y(r.value))} width={step*.64} height={Math.abs(zero-y(r.value))} rx={2} fill={r.value<0?'var(--danger)':'var(--primary)'} opacity={index===null||index===i?1:.4}/><rect x={x} y={top} width={step} height={plot} fill="transparent" onMouseEnter={()=>setIndex(i)} onMouseLeave={()=>setIndex(null)} onClick={()=>setIndex(i)}><title>{label(r.date)} · {format(r.value)} {currency}</title></rect>{(i===rows.length-1||(i%labelStride===0&&(!responsive||i===0||rows.length-1-i>=labelStride)))&&<text x={x+step/2} y={h-8} textAnchor="middle" fill="var(--text-muted)" fontSize="10">{label(r.date)}</text>}</g>})}</svg><label className="dc-chart-detail">{language==='en'?'Date detail (UTC)':'Détail par date (UTC)'}<select value={index??''} onChange={e=>setIndex(e.target.value===''?null:Number(e.target.value))}><option value="">—</option>{rows.map((r,i)=><option key={i} value={i}>{label(r.date)} · {format(r.value)} {currency}</option>)}</select></label>{selected&&<small>{label(selected.date)} · {format(selected.value)} {currency}</small>}</div>
}
