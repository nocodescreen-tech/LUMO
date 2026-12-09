import {Download} from 'lucide-react';
import {toast} from 'sonner';
import {useAuthStore} from '../../store/useAuthStore';
import {exportStyledWorkbook} from '../../utils/exportUtils';
import {exportToPDF} from '../../utils/reportPDF';
import {contactDirectoryReport, type DirectoryContact, type DirectoryKind} from '../../utils/contactDirectoryReport';

export function DirectoryExportActions({kind, contacts, page, language, busy}: {
  kind: DirectoryKind; contacts: readonly DirectoryContact[]; page: number; language: string; busy: boolean;
}) {
  const user = useAuthStore(state => state.user);
  const en = language === 'en';
  const disabled = busy || !contacts.length || !user;
  const exportPage = (format: 'pdf' | 'xlsx') => {
    if (disabled) return;
    const report = contactDirectoryReport(kind, contacts, page, language);
    if (format === 'pdf') {
      exportToPDF(report.pdfRows, report.title, {...user, preferences: {...user?.preferences, language}},
        {columns: report.columns, subtitle: report.scope});
      return;
    }
    const slug = kind === 'clients' ? 'clients' : 'fournisseurs';
    void exportStyledWorkbook([report.sheet], `LUMO-${slug}-page-${page}-${new Date().toISOString().slice(0,10)}`)
      .catch(() => toast.error(en ? 'Excel export unavailable.' : 'Export Excel indisponible.'));
  };

  return <div className="ic-directory-exports" role="group" aria-label={en ? 'Export current page' : 'Exporter la page affichée'}>
    <small>{en ? 'Current page' : 'Page affichée'}</small>
    <button type="button" className="btn-premium secondary" disabled={disabled} onClick={() => exportPage('pdf')}><Download size={16} aria-hidden="true"/> PDF</button>
    <button type="button" className="btn-premium secondary" disabled={disabled} onClick={() => exportPage('xlsx')}><Download size={16} aria-hidden="true"/> Excel</button>
  </div>;
}
