type SheetJs = typeof import('xlsx');

/** The only importable sheet is intentionally blank apart from its headers. */
export function emptyProductImportSheet(xlsx: SheetJs, keys: string[]) {
  return xlsx.utils.aoa_to_sheet([keys]);
}

export function reviewSelection(
  rows: ReadonlyArray<{line: number; code: string}>,
  previous: readonly number[] = [],
) {
  const selected = new Set(previous);
  return rows.filter(row => row.code === 'ready' && selected.has(row.line)).map(row => row.line);
}
