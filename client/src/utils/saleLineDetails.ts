// Render the recorded sale/article snapshot, not today's product catalogue.
export function saleLineDetails(item:{metadata?:unknown;serialUnits?:unknown},lang:'fr'|'en'):string[]{
 const specs=item.metadata && typeof item.metadata==='object' && !Array.isArray(item.metadata)
  ? Object.entries(item.metadata).flatMap(([key,value])=>{
      const label=key.trim();
      if(!label||(typeof value!=='string'&&typeof value!=='number'&&typeof value!=='boolean')||
         (typeof value==='number'&&!Number.isFinite(value)))return [];
      const text=typeof value==='boolean'?(value?(lang==='fr'?'Oui':'Yes'):(lang==='fr'?'Non':'No')):String(value).trim();
      return text?[label+' : '+text]:[];
    }) : [];
 const serials=Array.isArray(item.serialUnits) ? Array.from(new Set(item.serialUnits.flatMap(unit=>
   typeof unit?.serial==='string'&&unit.serial.trim()?[unit.serial.trim()]:[],
  ))) : [];
 return [...specs,...serials.map(serial=>(lang==='fr'?'N° de série':'Serial number')+' : '+serial)];
}
