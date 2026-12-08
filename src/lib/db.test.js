import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';

vi.mock('pg', () => ({ Pool: class extends EventEmitter {} }));
const log = vi.fn();
vi.mock('./logger.js', () => ({ log: (...args) => log(...args) }));

import pool from './db.js';

describe('shared pg pool', () => {
    it('logs an idle client error once instead of throwing', () => {
        const error = Object.assign(new Error('Connection terminated unexpectedly'), { code: 'ECONNRESET' });

        expect(() => pool.emit('error', error)).not.toThrow();

        expect(log).toHaveBeenCalledTimes(1);
        expect(log).toHaveBeenCalledWith('error', 'db.pool.idle_client_error', { error });
    });

    it('keeps the connection string out of the log fields', () => {
        log.mockClear();
        const error = new Error('boom');
        pool.emit('error', error);
        const fields = log.mock.calls[0][2];
        expect(Object.keys(fields)).toEqual(['error']);
    });
});
