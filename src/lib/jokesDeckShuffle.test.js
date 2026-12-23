import { describe, expect, it } from 'vitest';
import { shuffle } from './jokesDeckShuffle';

describe('shuffle', () => {
    it('returns a reordered copy with the same items', () => {
        const list = [1, 2, 3, 4];
        expect(shuffle(list, () => 0)).toEqual([2, 3, 4, 1]);
        expect(list).toEqual([1, 2, 3, 4]);
        expect(shuffle([])).toEqual([]);
    });
});
