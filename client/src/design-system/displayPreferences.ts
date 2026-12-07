export type DisplayPreferences = { text: 'standard'|'large'; density: 'comfortable'|'compact' };
const key='lumo-device-display-v1';
const initial:DisplayPreferences={text:'standard',density:'comfortable'};

export function readDisplayPreferences():DisplayPreferences {
  try {
    const value=JSON.parse(localStorage.getItem(key)||'null');
    return {text:value?.text==='large'?'large':'standard',density:value?.density==='compact'?'compact':'comfortable'};
  } catch { return initial; }
}
export function applyDisplayPreferences(value=readDisplayPreferences()) {
  document.documentElement.dataset.lumoText=value.text;
  document.documentElement.dataset.lumoNavDensity=value.density;
}
export function saveDisplayPreferences(value:DisplayPreferences) {
  try { localStorage.setItem(key,JSON.stringify(value)); } catch { /* Current tab still applies the choice. */ }
  applyDisplayPreferences(value);
}
