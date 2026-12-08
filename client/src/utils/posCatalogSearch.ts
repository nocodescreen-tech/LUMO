import {familyName} from './posFamilies';
import { variantMode, variantRows, type VariantSource } from './productVariants';

type SearchableProduct = VariantSource & { nom: string; categorie?: string; codeBarre?: string };
type SearchEntry<T> = { product: T; documents: string[][]; barcode: string };

function normalize(value: string) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

function tokenize(value: string) {
  return normalize(value)
    // Capacity is one token: 8 GB and 8 Go both match, but 18 Go does not.
    .replace(/\b(\d+(?:[.,]\d+)?)\s*(gb|go|tb|to|mb|mo)\b/g, (_, number: string, unit: string) =>
      ' size' + number.replace(/[.,]/g, 'decimal') + unit[0] + 'o ')
    .match(/[\p{L}\p{N}]+/gu) || [];
}

export function indexPosCatalog<T extends SearchableProduct>(products: T[]): SearchEntry<T>[] {
  return products.map(product => {
    const base = tokenize([product.nom, product.categorie, familyName(product.metadata)].filter(Boolean).join(' '));
    const variants = variantRows(product);
    const tokensByVariant = variants.map(row => tokenize(row.nom + ' ' + row.valeur));
    const documents = variantMode(product) === 'options'
      ? [[...base, ...tokensByVariant.flat()]]
      : tokensByVariant.length ? tokensByVariant.map(tokens => [...base, ...tokens]) : [base];
    return {product, documents, barcode: normalize(String(product.codeBarre ?? '')).trim()};
  });
}

export function searchPosCatalog<T extends SearchableProduct>(index: SearchEntry<T>[], query: string): T[] {
  const tokens = tokenize(query);
  const code = normalize(query.trim());
  return index.filter(entry => !tokens.length || (code && entry.barcode === code) ||
    entry.documents.some(document => tokens.every(token => document.some(word =>
      token.startsWith('size') || /^\d/u.test(token) ? word === token : word.startsWith(token)
    )))
  ).map(entry => entry.product);
}
