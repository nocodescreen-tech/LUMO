import {afterEach,expect,test,vi} from 'vitest';
import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import BackupRecoveryDetails from '../components/common/BackupRecoveryDetails';
import {backupNeedsReview,backupRecoveryReference,recoveryCommand} from '../utils/backupRecoveryReference';

const archiveId='61f00000-2be0-4000-8000-00000000004a';
const digest='a'.repeat(64);
const model={mode:'SCHEDULED',ownerId:123,archiveId,digest};
const descriptor=Object.getOwnPropertyDescriptor(navigator,'clipboard');
afterEach(()=>{
 cleanup();
 if(descriptor)Object.defineProperty(navigator,'clipboard',descriptor);
 else Reflect.deleteProperty(navigator,'clipboard');
});
test('only accepts real-sized identifiers on scheduled runs',()=>{
 expect(backupRecoveryReference(model)).toEqual({ownerId:123,archiveId,sha256:digest});
 for(const patch of [{mode:'DOWNLOAD'},{ownerId:'123'},{ownerId:0},{digest:null},{digest:digest+'\n'},{digest:'x; cat anything'},{archiveId:archiveId+'\n'}])
  expect(backupRecoveryReference({...model,...patch})).toBeNull();
 expect(recoveryCommand({ownerId:123,archiveId,sha256:digest+';'})).toBe('');
});
test('a stale run is flagged for review, not rewritten to failed',()=>{
 const createdAt='2025-02-01T00:00:00Z',now=Date.parse('2025-02-01T02:00:00Z');
 const run={mode:'SCHEDULED',status:'RUNNING',createdAt,finishedAt:null};
 expect(backupNeedsReview(run,now-1)).toBe(false);
 expect(backupNeedsReview(run,now)).toBe(true);
 expect(backupNeedsReview({...run,status:'FAILED'},now)).toBe(false);
 expect(backupNeedsReview({...run,finishedAt:createdAt},now)).toBe(false);
 expect(run.status).toBe('RUNNING');
});
test('clipboard rejection leaves a selected, read-only command',async()=>{
 const writeText=vi.fn().mockRejectedValue(new Error('No access'));
 Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText}});
 const onClose=vi.fn();
 render(<BackupRecoveryDetails reference={backupRecoveryReference(model)!} fr onClose={onClose}/>);
 const input=screen.getByRole('textbox') as HTMLTextAreaElement;
 expect(input.readOnly).toBe(true);
 expect(input.value).toContain('--owner-id 123 --archive-id '+archiveId+' --sha256 '+digest);
 expect(input.value).not.toMatch(/secret|key=|password/i);
 fireEvent.click(screen.getByRole('button',{name:'Copier la commande'}));
 await screen.findByText(/texte est sélectionné/);
 expect(writeText).toHaveBeenCalledWith(input.value);
 expect(input.selectionEnd-input.selectionStart).toBe(input.value.length);
 expect(onClose).not.toHaveBeenCalled();
});
