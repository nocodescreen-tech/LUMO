import {Download} from 'lucide-react';
import {toast} from 'sonner';
import {useAuthStore} from '../../store/useAuthStore';
import {exportStyledWorkbook} from '../../utils/exportUtils';
import {exportToPDF} from '../../utils/reportPDF';
import type {activityJournalReport} from '../../utils/journalReport';

export function JournalExportActions({language, busy, count, report, file}: {
  language:string; busy:boolean; count:number; report:()=>ReturnType<typeof activityJournalReport>; file:string;
}) {
  const user=useAuthStore(state=>state.user);
  const en=language==='en';
  const disabled=busy || !count || !user;
  const run = (format:'pdf'|'xlsx') => {
    if(disabled) return;
    const data=report();
    if(format==='pdf') exportToPDF(data.pdfRows,data.title,{...user,preferences:{...user?.preferences,language}},
      {columns:data.columns,subtitle:data.scope});
    else void exportStyledWorkbook([data.sheet],file+'-'+new Date().toISOString().slice(0,10))
      .catch(()=>toast.error(en?'Excel export unavailable.':'Export Excel indisponible.'));
  };
  return <div className="ic-directory-exports" role="group" aria-label={en?'Export journal':'Exporter le journal'}>
    <button type="button" className="btn-premium secondary" disabled={disabled} onClick={()=>run('pdf')}><Download size={16} aria-hidden="true"/> PDF</button>
    <button type="button" className="btn-premium secondary" disabled={disabled} onClick={()=>run('xlsx')}><Download size={16} aria-hidden="true"/> Excel</button>
  </div>;
}
