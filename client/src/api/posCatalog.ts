// The POS needs the entire scoped catalogue for exact, unambiguous barcode lookup.
const PAGE_LIMIT = 100;
const MAX_PAGES = 200;
const MAX_CONCURRENT_PAGES = 3;

type ProductRow = {
    id: number;
    availableStock?: number | string;
    unallocatedStock?: number | string;
    stock: number | string;
};
type CatalogPage<T> = {
    data: T[];
    branchKey: number;
    warehouseId: number | null;
    warehouseName?: string | null;
    pagination: { pages: number; total?: number; page?: number };
};

function assertScope<T>(page: CatalogPage<T>) {
    if (!Array.isArray(page?.data) || !Number.isSafeInteger(page.branchKey) || page.branchKey < 0 ||
        (page.warehouseId !== null && (!Number.isSafeInteger(page.warehouseId) || page.warehouseId <= 0))) {
        throw new Error('Invalid POS catalogue scope');
    }
}

export async function loadPosCatalog<T extends ProductRow>(
    fetchPage: (page: number, limit: number, signal: AbortSignal) => Promise<CatalogPage<T>>,
    controller: AbortController,
    expectedWarehouse?: number | null,
) {
    const { signal } = controller;
    try {
        signal.throwIfAborted();
        const first = await fetchPage(1, PAGE_LIMIT, signal);
        signal.throwIfAborted();
        assertScope(first);
        const { branchKey, warehouseId, warehouseName } = first;
        const { pages, total } = first.pagination ?? {};
        if (!Number.isSafeInteger(pages) || pages < 0 || pages > MAX_PAGES ||
            (expectedWarehouse !== undefined && warehouseId !== expectedWarehouse) ||
            (total !== undefined && (!Number.isSafeInteger(total) || total < 0 || Math.ceil(total / PAGE_LIMIT) !== pages))) {
            throw new Error('Invalid POS catalogue pagination or location');
        }
        const byPage = new Array<T[]>(Math.max(pages, 1));
        const accept = (index: number, page: CatalogPage<T>) => {
            assertScope(page);
            const size = total === undefined ? undefined : Math.max(0, Math.min(PAGE_LIMIT, total - (index - 1) * PAGE_LIMIT));
            if (page.branchKey !== branchKey || page.warehouseId !== warehouseId ||
                page.pagination?.pages !== pages || page.pagination?.total !== total ||
                (page.pagination?.page !== undefined && page.pagination.page !== index) ||
                (size !== undefined && page.data.length !== size) || (pages === 0 && page.data.length !== 0)) {
                throw new Error('POS catalogue changed while loading');
            }
            byPage[index - 1] = page.data;
        };

        accept(1, first);
        let nextPage = 2;
        await Promise.all(Array.from({ length: Math.min(MAX_CONCURRENT_PAGES, byPage.length - 1) }, async () => {
            while (!signal.aborted && nextPage <= byPage.length) {
                const page = nextPage++;
                const result = await fetchPage(page, PAGE_LIMIT, signal);
                signal.throwIfAborted();
                accept(page, result);
            }
        }));
        signal.throwIfAborted();

        const seen = new Set<number>();
        const products = byPage.flat().map(product => {
            if (!Number.isSafeInteger(product?.id) || product.id <= 0 || seen.has(product.id)) {
                throw new Error('POS catalogue contains duplicate or invalid references');
            }
            seen.add(product.id);
            return { ...product, stock: Number(product.availableStock ?? product.unallocatedStock ?? product.stock) };
        });
        return { products, branchKey, warehouseId, warehouseName: warehouseName || null };
    } catch (error) {
        controller.abort();
        throw error;
    }
}
