import { useAuthStore } from '../store/useAuthStore';
import type { ReportSheet } from './styledWorkbook';
import { toast } from 'sonner';

const isTauriEnv = () =>
  typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

// Sauvegarde un Blob : boîte "Enregistrer sous" native dans Tauri, téléchargement classique sur le web.
export const saveBlob = async (blob: Blob, fileName: string) => {
  if (isTauriEnv()) {
    const { save } = await import('@tauri-apps/plugin-dialog');
    const { writeFile } = await import('@tauri-apps/plugin-fs');
    const path = await save({
      defaultPath: fileName,
      filters: [
        { name: 'Excel', extensions: ['xls', 'xlsx'] },
        { name: 'Tous les fichiers', extensions: ['*'] },
      ],
    });
    if (!path) return;
    const bytes = new Uint8Array(await blob.arrayBuffer());
    await writeFile(path, bytes);
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
};

export const exportStyledWorkbook=async(sheets:ReportSheet[],fileName:string)=>{
    const {user,language}=useAuthStore.getState();
    const [X,{buildStyledWorkbook}]=await Promise.all([import('xlsx'),import('./styledWorkbook')]);
    const bytes=buildStyledWorkbook(X,sheets,{company:user?.entreprise?.nom,language});
    const ext=fileName.toLowerCase().endsWith('.xlsx')?'':'.xlsx';
    await saveBlob(new Blob([bytes.slice().buffer],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),fileName+ext);
};
const dated=(name:string)=>name.replace(/\.(xlsx|xls)$/i,'')+'_'+new Date().toISOString().slice(0,10);
const sheetFromRecords=(name:string,data:Record<string,any>[]):ReportSheet=>{
    const headers=[...new Set(data.flatMap(Object.keys))];
    return {name,headers,rows:data.map(row=>headers.map(key=>{
      const value=row[key];
      if(value==null||value instanceof Date||['string','number','boolean'].includes(typeof value))return value;
      return JSON.stringify(value);
    }))};
};
const errorNotice=()=>toast.error(useAuthStore.getState().language==='en'?'Excel export unavailable.':'Export Excel indisponible.');
export const exportToExcel=(data:Record<string,any>[],fileName:string,moduleName='Rapport')=>{
    if(data?.length)void exportStyledWorkbook([sheetFromRecords(moduleName,data)],dated(fileName)).catch(errorNotice);
};
export const exportMultiSheetExcel=(sheets:{name:string;data:Record<string,any>[]}[],fileName:string)=>{
    const reports=sheets.filter(s=>s.data?.length).map(s=>sheetFromRecords(s.name,s.data));
    if(reports.length)void exportStyledWorkbook(reports,dated(fileName)).catch(errorNotice);
};
