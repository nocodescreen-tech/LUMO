function variantError() {
  const error = new Error('La configuration est incomplète ou a changé. Choisissez à nouveau les caractéristiques dans la caisse.');
  error.statusCode = 409;
  return error;
}

function saleVariantSelection(product, item, fromQuote = false) {
  const rows = [];
  for (const row of Array.isArray(product.variantes) ? product.variantes : []) {
    if (typeof row?.nom !== 'string' || typeof row?.valeur !== 'string') continue;
    const label = row.nom.trim();
    const value = row.valeur.trim();
    if (label && value) rows.push({label, value});
  }
  if (fromQuote || !rows.length) return {name:product.nom, metadata:null};
  if (product.metadata?.posVariantMode !== 'options') {
    // Older POS builds sent one label/value in metadata instead of the structured selection.
    const metadata = item.metadata;
    const choices = item.selectedVariantes === undefined && metadata && typeof metadata === 'object' && !Array.isArray(metadata)
      ? Object.entries(metadata).map(([nom,valeur])=>({nom,valeur})) : item.selectedVariantes;
    if (!Array.isArray(choices) || choices.length!==1 || typeof choices[0]?.nom!=='string' || typeof choices[0]?.valeur!=='string') throw variantError();
    const label=choices[0].nom.trim().toLowerCase(), value=choices[0].valeur.trim();
    const match=rows.find(row=>row.label.toLowerCase()===label && row.value===value);
    if (!match) throw variantError();
    return {name:product.nom+' - '+match.label, metadata:Object.fromEntries([[match.label,match.value]])};
  }
  const groups = new Map();
  for (const {label,value} of rows) {
    const options = value.split(',').map(s => s.trim()).filter(Boolean);
    if (!options.length) continue;
    const key = label.toLowerCase();
    const found = groups.get(key) ?? {label, values:new Set()};
    for (const value of options) found.values.add(value);
    groups.set(key, found);
  }
  if (!groups.size) return {name: product.nom, metadata:null};
  if (!Array.isArray(item.selectedVariantes) || item.selectedVariantes.length !== groups.size) throw variantError();
  const selected = new Map();
  for (const choice of item.selectedVariantes) {
    if (typeof choice?.nom !== 'string' || typeof choice?.valeur !== 'string') throw variantError();
    const key = choice.nom.trim().toLowerCase(), value = choice.valeur.trim();
    if (!groups.get(key)?.values.has(value) || selected.has(key)) throw variantError();
    selected.set(key,value);
  }
  return {name:product.nom, metadata:Object.fromEntries(Array.from(groups, ([key, group]) => [group.label, selected.get(key)]))};
}

module.exports = {saleVariantSelection};
