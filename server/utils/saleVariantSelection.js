function variantError() {
  const error = new Error('La configuration est incomplète ou a changé. Choisissez à nouveau les caractéristiques dans la caisse.');
  error.statusCode = 409;
  return error;
}

function saleVariantSelection(product, item, fromQuote = false) {
  if (product.metadata?.posVariantMode !== 'options') return null;
  const groups = new Map();
  for (const row of Array.isArray(product.variantes) ? product.variantes : []) {
    if (typeof row?.nom !== 'string' || typeof row?.valeur !== 'string') continue;
    const label = row.nom.trim();
    const options = row.valeur.split(',').map(s => s.trim()).filter(Boolean);
    if (!label || !options.length) continue;
    const key = label.toLowerCase();
    const found = groups.get(key) ?? {label, values:new Set()};
    for (const value of options) found.values.add(value);
    groups.set(key, found);
  }
  if (!groups.size || fromQuote) return {name: product.nom, metadata:null};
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
