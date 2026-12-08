import {act,fireEvent,render,screen} from '@testing-library/react';
import {expect,test,vi} from 'vitest';
import ConfirmModal from '../components/common/ConfirmModal';

test('confirmation stays open while the write is pending and blocks another click',async()=>{
 let finish!:()=>void;
 const onConfirm=vi.fn(()=>new Promise<void>(resolve=>{finish=resolve}));
 const onClose=vi.fn();
 render(<ConfirmModal isOpen onClose={onClose} onConfirm={onConfirm} title="Modifier le produit" message="Confirmer la modification" confirmText="Appliquer" cancelText="Annuler"/>);
 fireEvent.click(screen.getByRole('button',{name:'Appliquer'}));
 expect(screen.getByRole('button',{name:'En cours…'}).hasAttribute('disabled')).toBe(true);
 fireEvent.click(screen.getByRole('button',{name:'Annuler'}));
 expect(onConfirm).toHaveBeenCalledTimes(1);
 expect(onClose).not.toHaveBeenCalled();
 await act(async()=>finish());
 expect(onClose).toHaveBeenCalledTimes(1);
});
test('a failed action does not close or pretend to succeed',async()=>{
 const onClose=vi.fn();
 render(<ConfirmModal isOpen onClose={onClose} onConfirm={async()=>{throw new Error('test')}} title="Action" message="À valider" confirmText="Appliquer"/>);
 fireEvent.click(screen.getByRole('button',{name:'Appliquer'}));
 expect(await screen.findByRole('alert')).toBeTruthy();
 expect(onClose).not.toHaveBeenCalled();
});
