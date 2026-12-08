import {render,screen,fireEvent,cleanup} from '@testing-library/react';
import {MemoryRouter} from 'react-router-dom';
import {afterEach,expect,test} from 'vitest';
import WorkspaceSetup,{showsWorkspaceSetup} from '../components/setup/WorkspaceSetup';

afterEach(()=>{cleanup();localStorage.clear()});
const open=(props:{id:number;plan:string[]|null;products?:number;sales?:number})=>render(<MemoryRouter><WorkspaceSetup {...props}/></MemoryRouter>);
test('does not present unknown statistics as failed or unfinished setup for an established workspace',()=>{
 expect(showsWorkspaceSetup(null,undefined)).toBe(false);
 expect(showsWorkspaceSetup([],undefined)).toBe(true);
 expect(showsWorkspaceSetup(['pos'],1)).toBe(false);
 expect(showsWorkspaceSetup(['pos'],0)).toBe(true);
});
test('routes optional POS through Modules and marks only a verified product step complete',()=>{
 open({id:44,plan:[],sales:0,products:1});
 expect(screen.getByRole('link',{name:'Choisir les modules'}).getAttribute('href')).toBe('/settings#modules');
 expect(screen.getByText('Fait').closest('li')?.textContent).toContain('Préparer le catalogue');
 expect(screen.queryByRole('link',{name:'Ouvrir le POS'})).toBeNull();
});
test('hide preference is device-local, scoped to one owner, and reversible',()=>{
 const first=open({id:44,plan:[],sales:0});
 fireEvent.click(screen.getByRole('button',{name:'Masquer le guide'}));
 first.unmount();
 const reopened=open({id:44,plan:[],sales:0});
 expect(screen.queryByRole('heading',{name:'Préparer votre espace LUMO'})).toBeNull();
 fireEvent.click(screen.getByRole('button',{name:'Afficher le guide de démarrage'}));
 expect(screen.getByRole('heading',{name:'Préparer votre espace LUMO'})).toBeDefined();
 fireEvent.click(screen.getByRole('button',{name:'Masquer le guide'}));
 reopened.unmount();
 open({id:45,plan:[],sales:0});
 expect(screen.getByRole('heading',{name:'Préparer votre espace LUMO'})).toBeDefined();
});
