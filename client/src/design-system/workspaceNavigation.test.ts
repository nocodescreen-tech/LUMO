import {describe, expect, it} from 'vitest';
import {searchable,settingsSection,visibleSettings,workspaceIcons} from './workspaceNavigation';
import {applyDisplayPreferences,readDisplayPreferences,saveDisplayPreferences} from './displayPreferences';

describe('workspace navigation and display',()=>{
  it('gives each workspace destination a distinct icon',()=>{
    const icons=Object.values(workspaceIcons);
    expect(new Set(icons).size).toBe(icons.length);
  });
  it('resolves historical Settings shortcuts without exposing restricted sections',()=>{
    expect(settingsSection('#devise','admin')).toBe('business');
    expect(settingsSection('#theme','vendeur')).toBe('appearance');
    expect(settingsSection('#backup','vendeur')).toBe('profile');
    expect(visibleSettings('superadmin').some(x=>x.id==='backup')).toBe(false);
    expect(settingsSection('#backup','admin')).toBe('backup');
    expect(searchable(' ÉCHÉANCE ')).toBe('echeance');
  });
  it('persists device preferences and uses safe defaults for unknown values',()=>{
    saveDisplayPreferences({text:'large',density:'compact'});
    expect(readDisplayPreferences()).toEqual({text:'large',density:'compact'});
    expect(document.documentElement.dataset.lumoText).toBe('large');
    expect(document.documentElement.dataset.lumoNavDensity).toBe('compact');
    localStorage.setItem('lumo-device-display-v1','{"text":"unknown"}');
    applyDisplayPreferences();
    expect(readDisplayPreferences()).toEqual({text:'standard',density:'comfortable'});
    localStorage.removeItem('lumo-device-display-v1');
  });
});
