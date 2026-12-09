import type {ReportColumn} from './reportPDF';
import type {ReportSheet} from './styledWorkbook';

export type DirectoryKind = 'clients' | 'suppliers';
type ContactKey = 'nom' | 'telephone' | 'email' | 'adresse' | 'categorie';
export type DirectoryContact = Partial<Record<ContactKey, unknown>>;

export function contactDirectoryReport(kind: DirectoryKind, contacts: readonly DirectoryContact[], page: number, lang: string) {
  const L = (fr: string, en: string) => lang === 'en' ? en : fr;
  const name = kind === 'clients' ? L('Clients', 'Customers') : L('Fournisseurs', 'Suppliers');
  const title = kind === 'clients' ? L('Répertoire des clients', 'Customer directory') : L('Répertoire des fournisseurs', 'Supplier directory');
  const scope = L('Page affichée', 'Current page') + ' : ' + page;
  const columns: (ReportColumn & {key: ContactKey})[] = [
    {key: 'nom', label: L('Nom', 'Name')},
    {key: 'telephone', label: L('Téléphone', 'Phone')},
    {key: 'email', label: L('E-mail', 'Email')},
    {key: 'adresse', label: L('Adresse', 'Address')},
  ];
  if (kind === 'suppliers') columns.push({key: 'categorie', label: L('Catégorie', 'Category')});
  const rows = contacts.map(contact => columns.map(({key}) => typeof contact[key] === 'string' ? contact[key] as string : ''));
  const pdfRows = rows.map(row => Object.fromEntries(columns.map(({key}, i) => [key, row[i]])));
  const sheet: ReportSheet = {name, title, scope, headers: columns.map(({label}) => label), rows};
  return {title, scope, columns, pdfRows, sheet};
}
