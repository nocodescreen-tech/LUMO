import {reportTheme as theme} from './reportTheme';

type Xlsx=typeof import('xlsx');
type Cell=string|number|boolean|Date|null|undefined;
export type ReportSheet={name:string;title?:string;headers:string[];rows:Cell[][];scope?:string};
export type WorkbookBrand={company?:string;language?:string;createdAt?:Date};

export function reportNumber(value:unknown):string|number|null{
 if(value==null||value==='')return null;
 if(typeof value==='number')return Number.isFinite(value)?value:null;
 const str=String(value).trim();
 if(!/^[+-]?\d+(?:\.\d+)?$/.test(str))return str;
 const digits=str.replace(/\D/g,'').replace(/^0+/,'').replace(/0+$/,'').length;
 const n=Number(str);
 // Excel stores at most 15 significant digits. Keep exceptional amounts exact as text.
 return digits<=15&&Number.isFinite(n)&&(!Number.isInteger(n)||Number.isSafeInteger(n)&&Math.abs(n)<1e15)?n:str;
}
function sheetName(raw:string,used:Set<string>){
 const base=raw.replace(/[:\\/?*\[\]\x00-\x1f]/g,' ').trim().replace(/^'+|'+$/g,'').slice(0,31)||'Rapport';
 let title=base,suffix=1;
 while(used.has(title.toLowerCase())){const tag=' '+ ++suffix;title=base.slice(0,31-tag.length)+tag;}
 used.add(title.toLowerCase());return title;
}
const rgb=(color:string)=>'FF'+color.slice(1);
const font=(size:number,color:string,bold=false)=>`<font>${bold?'<b/>':''}<sz val="${size}"/><color rgb="${rgb(color)}"/><name val="Arial"/><family val="2"/></font>`;
const fill=(color:string)=>`<fill><patternFill patternType="solid"><fgColor rgb="${rgb(color)}"/><bgColor indexed="64"/></patternFill></fill>`;
const style=(fontId:number,fillId:number,borderId=0,numFmtId=0,align='left',wrap=false)=>
 `<xf numFmtId="${numFmtId}" fontId="${fontId}" fillId="${fillId}" borderId="${borderId}" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"${numFmtId?' applyNumberFormat="1"':''}><alignment horizontal="${align}" vertical="center"${wrap?' wrapText="1"':''}/></xf>`;
function styleSheet(){
 const styles=[
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>', // 0
  style(1,2), // company strip
  style(2,3), // report title
  style(3,0), // scope / timestamp
  style(1,4,0,0,'left',true), // table heading
  style(0,0,1,0,'left',true),style(0,5,1,0,'left',true),
  style(0,0,1,164,'right'),style(0,5,1,164,'right'),
  style(0,0,1,165,'left'),style(0,5,1,165,'left'),
 ];
 return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+
 `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="2"><numFmt numFmtId="164" formatCode="#,##0.###############;-#,##0.###############;0"/><numFmt numFmtId="165" formatCode="yyyy-mm-dd hh:mm &quot;UTC&quot;"/></numFmts>
  <fonts count="4">${font(10,theme.ink)}${font(10,theme.white,true)}${font(17,theme.ink,true)}${font(10,theme.muted)}</fonts>
  <fills count="6"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${fill(theme.accent)}${fill(theme.accentSoft)}${fill(theme.ink)}${fill(theme.stripe)}</fills>
  <borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top/><bottom style="thin"><color rgb="${rgb(theme.line)}"/></bottom><diagonal/></border></borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="${styles.length}">${styles.join('')}</cellXfs>
  <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
 </styleSheet>`;
}

const valueForSheet=(value:Cell)=>typeof value==='number'&&!Number.isFinite(value)?null:
 value instanceof Date&&!Number.isFinite(+value)?null:value??null;

export function buildStyledWorkbook(X:Xlsx,sheets:ReportSheet[],brand:WorkbookBrand={}):Uint8Array{
 if(!sheets.length||sheets.some(s=>!s.headers.length))throw new Error('Aucun tableau à exporter.');
 const wb=X.utils.book_new(),seen=new Set<string>(),language=brand.language==='en'?'en':'fr';
 const extraction=(brand.createdAt??new Date()).toISOString().slice(0,16).replace('T',' ')+' UTC';
 const layouts=sheets.map(sheet=>{
  const rows=sheet.rows.map(row=>sheet.headers.map((_,i)=>valueForSheet(row[i])));
  const info=[sheet.scope,(language==='en'?'Exported ':'Exporté le ')+extraction].filter(Boolean).join('  ·  ');
  const ws=X.utils.aoa_to_sheet([[brand.company?.trim()||'LUMO'],[sheet.title||sheet.name],[info],[],sheet.headers,...rows.map(row=>row.map(cell=>cell instanceof Date?cell.getTime()/86400000+25569:cell))]);
  const end=X.utils.encode_col(sheet.headers.length-1);
  if(sheet.headers.length>1)ws['!merges']=[0,1,2].map(r=>({s:{r,c:0},e:{r,c:sheet.headers.length-1}}));
  if(rows.length)ws['!autofilter']={ref:'A5:'+end+(5+rows.length)};
  const widths=sheet.headers.map(v=>Math.min(58,Math.max(15,v.length+4)));
  rows.forEach(row=>row.forEach((cell,i)=>{if(cell!=null)widths[i]=Math.min(58,Math.max(widths[i],Math.min(String(cell).length+3,58)));}));
  ws['!cols']=widths.map(wch=>({wch}));
  ws['!rows']=[{hpt:22},{hpt:32},{hpt:22},{hpt:8},{hpt:29},...rows.map(row=>({
   hpt:Math.min(76,Math.max(19,...row.map((cell,i)=>typeof cell==='string'?15*Math.max(1,Math.ceil(cell.length/Math.max(12,widths[i]-2)),cell.split('\n').length)+3:19)))
  }))];
  X.utils.book_append_sheet(wb,ws,sheetName(sheet.name,seen));
  return rows;
 });
 const bytes=X.write(wb,{bookType:'xlsx',type:'array'});
 // SheetJS handles workbook data and XML escaping. Its ZIP API lets us add styles to
 // freshly generated documents only, without parsing or trusting an uploaded workbook.
 const zip=X.CFB.read(new Uint8Array(bytes),{type:'array'}),decoder=new TextDecoder(),encoder=new TextEncoder();
 const replace=(file:string,update:(old:string)=>string)=>{
  const entry=X.CFB.find(zip,file);
  if(!entry?.content)throw new Error('Rapport Excel incomplet.');
  const data=encoder.encode(update(decoder.decode(new Uint8Array(entry.content))));
  entry.content=data;entry.size=data.length;
 };
 replace('/xl/styles.xml',()=>styleSheet());
 for(let i=0;i<layouts.length;i++)replace('/xl/worksheets/sheet'+(i+1)+'.xml',xml=>xml
  .replace(/<sheetView workbookViewId="0"\s*\/>/,'<sheetView showGridLines="0" workbookViewId="0"><pane ySplit="5" topLeftCell="A6" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A6" sqref="A6"/></sheetView>')
  .replace(/<c\b([^>]*\br="([A-Z]+\d+)"[^>]*)>/g,(_,attrs:string,address:string)=>{
    const {r,c}=X.utils.decode_cell(address);
    const cell=layouts[i][r-5]?.[c],stripe=(r-5)%2!==0?1:0;
    const id=r===0?1:r===1?2:r===2?3:r===4?4:cell instanceof Date?9+stripe:
      typeof cell==='number'?7+stripe:5+stripe;
    return '<c'+attrs.replace(/\s+s="\d+"/,'')+' s="'+id+'">';
  }));
 return new Uint8Array(X.CFB.write(zip,{type:'array',fileType:'zip',compression:true}));
}
