export type VariantChoice = { nom: string; valeur: string };
export type VariantMode = 'options' | 'configurations';
export type VariantSource = { variantes?: unknown; metadata?: Record<string, unknown> | null };

export function variantMode(product: VariantSource): VariantMode {
  return product.metadata?.posVariantMode === 'options' ? 'options' : 'configurations';
}

export function variantRows(product: VariantSource): VariantChoice[] {
  if (!Array.isArray(product.variantes)) return [];
  return product.variantes.flatMap(row => {
    if (!row || typeof row.nom !== 'string' || typeof row.valeur !== 'string') return [];
    const nom = row.nom.trim(), valeur = row.valeur.trim();
    return nom && valeur ? [{nom, valeur}] : [];
  });
}

export function variantGroups(rows: VariantChoice[]) {
  const groups = new Map<string, {nom: string; options: Set<string>}>();
  for (const row of rows) {
    const key = row.nom.toLowerCase();
    const group = groups.get(key) ?? {nom: row.nom, options: new Set<string>()};
    for (const option of row.valeur.split(',').map(v => v.trim()).filter(Boolean)) group.options.add(option);
    if (group.options.size) groups.set(key, group);
  }
  return Array.from(groups.values(), ({nom, options}) => ({nom, options: Array.from(options)}));
}

export function variantCartKey(productId: number, choices: VariantChoice[]) {
  return JSON.stringify([productId, choices.map(({nom,valeur}) => [nom,valeur]).sort(([a],[b]) => a < b ? -1 : a > b ? 1 : 0)]);
}
