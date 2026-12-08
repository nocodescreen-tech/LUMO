type IdentifierFields = {id: number; codeBarre?: unknown; sku?: unknown; reference?: unknown};

export function resolvePosBarcode<T extends IdentifierFields>(products: T[], raw: string) {
  const code = raw.trim();
  const matches = new Map<number,T>();
  if (code) for (const product of products) {
    if ([product.codeBarre,product.sku,product.reference].some(value => typeof value === 'string' && value.trim() === code)) {
      matches.set(product.id,product);
    }
  }
  const product = matches.size === 1 ? matches.values().next().value : undefined;
  return {code, product, ambiguous: matches.size > 1};
}
