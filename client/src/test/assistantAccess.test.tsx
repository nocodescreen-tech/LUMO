import {render,screen,fireEvent} from '@testing-library/react';
import {MemoryRouter} from 'react-router-dom';
import {beforeEach,expect,test,vi} from 'vitest';
import AssistantAccess from '../components/dashboard/AssistantAccess';
vi.mock('../api/axios',()=>({default:{get:vi.fn(),delete:vi.fn(),post:vi.fn()}}));
import api from '../api/axios';
beforeEach(()=>vi.resetAllMocks());

test('inactive assistant stays discoverable without sending a request',()=>{
 render(<MemoryRouter><AssistantAccess enabled={false} pilot={false}/></MemoryRouter>);
 fireEvent.click(screen.getByRole('button',{name:'Assistant LUMO'}));
 expect(screen.getByRole('link',{name:'Gérer les modules'}).getAttribute('href')).toBe('/settings#modules');
 expect(api.get).not.toHaveBeenCalled();
});
test('pilot exposes live registers without loading chat history or showing a provider prompt',()=>{
 render(<MemoryRouter><AssistantAccess enabled pilot/></MemoryRouter>);
 fireEvent.click(screen.getByRole('button',{name:'Assistant LUMO'}));
 expect(screen.getByRole('button',{name:'Registres en direct'})).toBeTruthy();
 expect(screen.queryByRole('textbox')).toBeNull();
 expect(api.get).not.toHaveBeenCalled();
});

test('an old question can be reused without sending and history is deleted only after confirmation',async()=>{
 vi.mocked(api.get).mockResolvedValue({data:[{role:'user',content:'Quel est mon stock ?'},{role:'assistant',content:'Test'}]});
 vi.mocked(api.delete).mockResolvedValue({data:{success:true}});
 render(<MemoryRouter><AssistantAccess enabled pilot={false}/></MemoryRouter>);
 fireEvent.click(screen.getByRole('button',{name:'Assistant LUMO'}));
 fireEvent.click(await screen.findByRole('button',{name:'Reprendre dans le brouillon'}));
 expect((screen.getByRole('textbox',{name:'Votre question'}) as HTMLInputElement).value).toBe('Quel est mon stock ?');
 fireEvent.click(screen.getByRole('button',{name:'Effacer l’historique'}));
 expect(api.delete).not.toHaveBeenCalled();
 const dialog=await screen.findByRole('dialog',{name:'Effacer l’historique du chat ?'});
 const confirm=Array.from(dialog.querySelectorAll('button')).find(b=>b.textContent?.trim()==='Effacer l’historique')!;
 fireEvent.click(confirm);
 expect(await screen.findByText('Historique effacé.')).toBeTruthy();
 expect(api.delete).toHaveBeenCalledTimes(1);
 expect(api.delete).toHaveBeenCalledWith('/ai/chat/history');
});

test('register navigation selects an explicit source and does not auto-query records',async()=>{
 vi.mocked(api.get).mockResolvedValue({data:[{id:'produits',label:'Produits',path:'/products'}]});
 render(<MemoryRouter><AssistantAccess enabled pilot/></MemoryRouter>);
 fireEvent.click(screen.getByRole('button',{name:'Assistant LUMO'}));
 fireEvent.click(screen.getByRole('button',{name:'Registres en direct'}));
 expect(api.get).toHaveBeenCalledTimes(1);
 expect(api.get).toHaveBeenCalledWith('/ai/registers',expect.anything());
 expect(await screen.findByRole('option',{name:'Produits'})).toBeTruthy();
 expect((screen.getByRole('button',{name:'Consulter maintenant'}) as HTMLButtonElement).disabled).toBe(true);
 fireEvent.change(screen.getByRole('combobox',{name:'Registre'}),{target:{value:'produits'}});
 expect((screen.getByRole('button',{name:'Consulter maintenant'}) as HTMLButtonElement).disabled).toBe(false);
});

test('stock threshold requires a separate preview and identity form',async()=>{
 vi.mocked(api.get).mockResolvedValue({data:[]});
 vi.mocked(api.post).mockResolvedValueOnce({data:{review:'test-review',product:{id:14,name:'Cahier'},before:3,after:8,authentication:'password+totp'}})
  .mockResolvedValueOnce({data:{productId:14,threshold:8}});
 render(<MemoryRouter><AssistantAccess enabled pilot/></MemoryRouter>);
 fireEvent.click(screen.getByRole('button',{name:'Assistant LUMO'}));
 fireEvent.click(screen.getByRole('button',{name:'Seuil d’alerte'}));
 fireEvent.change(screen.getByLabelText('Identifiant du produit'),{target:{value:'14'}});
 fireEvent.change(screen.getByLabelText('Nouveau seuil'),{target:{value:'8'}});
 fireEvent.click(screen.getByRole('button',{name:'Vérifier la modification'}));
 expect(await screen.findByText('Cahier · #14')).toBeTruthy();
 expect(api.post).toHaveBeenCalledTimes(1);
 expect(api.post).toHaveBeenCalledWith('/ai/actions/product-threshold/preview',{productId:14,threshold:8});
 const pwd=screen.getByLabelText('Mot de passe LUMO') as HTMLInputElement;
 fireEvent.change(pwd,{target:{value:'synthetic-password'}});
 fireEvent.change(screen.getByLabelText('Code de l’application d’authentification'),{target:{value:'123456'}});
 fireEvent.click(screen.getByRole('button',{name:'Confirmer et enregistrer'}));
 expect(await screen.findByText('Seuil enregistré. La quantité en stock n’a pas changé.')).toBeTruthy();
 expect(api.post).toHaveBeenLastCalledWith('/ai/actions/product-threshold/confirm',{review:'test-review',password:'synthetic-password',code:'123456'});
 expect(pwd.value).toBe('');
});
