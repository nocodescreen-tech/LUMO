import { describe, expect, it } from 'vitest';
import { loadPosCatalog } from './posCatalog';

const row = (id: number) => ({ id, availableStock: '2', stock: 20 });
const page = (index: number, pages = 7, warehouseId = 2) => ({
    data: [row(index)], branchKey: 8, warehouseId, pagination: { pages, page: index },
});
const latch = () => {
    let resolve!: () => void;
    const promise = new Promise<void>(done => { resolve = done; });
    return { promise, resolve };
};

describe('POS scoped catalogue', () => {
    it('caps parallel reads at three and preserves page order across out-of-order responses', async () => {
        let active = 0, peak = 0;
        const requested: number[] = [];
        const gates = Array.from({ length: 8 }, latch);
        const done = loadPosCatalog(async (index, limit) => {
            expect(limit).toBe(100);
            requested.push(index);
            if (index > 1) {
                peak = Math.max(peak, ++active);
                await gates[index].promise;
                active--;
            }
            return page(index);
        }, new AbortController(), 2);
        await Promise.resolve();
        expect(requested).toEqual([1, 2, 3, 4]);
        for (const index of [4, 3, 2, 7, 5, 6]) {
            gates[index].resolve();
            await Promise.resolve();
            await Promise.resolve();
        }
        const result = await done;
        expect(peak).toBe(3);
        expect(result.products.map(({ id, stock }) => [id, stock])).toEqual(
            Array.from({ length: 7 }, (_, i) => [i + 1, 2]),
        );
    });

    it.each(['warehouse', 'branch', 'duplicate', 'pagination', 'fetch failed'])('rejects the entire load for %s', async issue => {
        const controller = new AbortController();
        await expect(loadPosCatalog(async index => {
            const result = page(index, 3);
            if (index !== 2) return result;
            if (issue === 'fetch failed') throw new Error('Offline');
            if (issue === 'warehouse') result.warehouseId = 3;
            if (issue === 'branch') result.branchKey = 9;
            if (issue === 'duplicate') result.data = [row(1)];
            if (issue === 'pagination') result.pagination.pages = 4;
            return result;
        }, controller, 2)).rejects.toThrow();
        expect(controller.signal.aborted).toBe(true);
    });

    it('does not publish a cancelled load even when an old response reaches the waiter', async () => {
        const controller = new AbortController();
        const gate = latch();
        let calls = 0;
        const pending = loadPosCatalog(async index => {
            calls++;
            await gate.promise;
            return page(index);
        }, controller);
        const guarded = expect(pending).rejects.toThrow();
        controller.abort();
        gate.resolve();
        await guarded;
        expect(calls).toBe(1);
    });

    it('supports an empty catalogue and rejects unexpected location before requesting more pages', async () => {
        const empty = { ...page(1, 0), data: [], pagination: { pages: 0, page: 1, total: 0 } };
        expect((await loadPosCatalog(async () => empty, new AbortController(), 2)).products).toEqual([]);
        let calls = 0;
        await expect(loadPosCatalog(async n => { calls++; return page(n); }, new AbortController(), 4)).rejects.toThrow();
        expect(calls).toBe(1);
    });
});
