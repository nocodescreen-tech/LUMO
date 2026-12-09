import {afterEach, expect, test, vi} from 'vitest';
import {cleanup, fireEvent, render, screen, within} from '@testing-library/react';
import {DirectoryExportActions} from '../components/common/DirectoryExportActions';
import {exportToPDF} from '../utils/reportPDF';
import {exportStyledWorkbook} from '../utils/exportUtils';

vi.mock('../store/useAuthStore',()=>({useAuthStore:(select: (state: unknown)=>unknown)=>select({user:{entreprise:{nom:'Démo'}}})}));
vi.mock('../utils/reportPDF',()=>({exportToPDF:vi.fn()}));
vi.mock('../utils/exportUtils',()=>({exportStyledWorkbook:vi.fn(async()=>{})}));
afterEach(()=>{cleanup(); vi.clearAllMocks();});

const props={kind:'clients' as const,contacts:[{nom:'Page filtrée',telephone:'0002',id:13}],page:2,language:'fr',busy:false};

test('page toolbar uses matching snapshots for both formats',()=>{
  render(<DirectoryExportActions {...props}/>);
  const group=within(screen.getByRole('group',{name:'Exporter la page affichée'}));
  fireEvent.click(group.getByRole('button',{name:'PDF'}));
  fireEvent.click(group.getByRole('button',{name:'Excel'}));
  expect(exportToPDF).toHaveBeenCalledWith(
    [{nom:'Page filtrée',telephone:'0002',email:'',adresse:''}], 'Répertoire des clients',
    expect.any(Object),expect.objectContaining({subtitle:'Page affichée : 2'}));
  expect(exportStyledWorkbook).toHaveBeenCalledWith(
    [expect.objectContaining({rows:[['Page filtrée','0002','','']],scope:'Page affichée : 2'})],
    expect.stringContaining('LUMO-clients-page-2-'));
});

test('cannot export incomplete or empty result sets',()=>{
  const {rerender}=render(<DirectoryExportActions {...props} busy/>);
  for(const button of screen.getAllByRole('button')) fireEvent.click(button);
  rerender(<DirectoryExportActions {...props} contacts={[]}/>);
  for(const button of screen.getAllByRole('button')) fireEvent.click(button);
  expect(exportToPDF).not.toHaveBeenCalled();
  expect(exportStyledWorkbook).not.toHaveBeenCalled();
});
