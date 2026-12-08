import { Pool } from 'pg';
import { getDatabaseConfig } from './databaseConfig.js';
import { log } from './logger.js';

// Route modules are evaluated during `next build`; defer required runtime
// database configuration so images can be built without baking in secrets.
const databaseConfig = process.env.POSTGRES_URL || process.env.DATABASE_URL
    ? getDatabaseConfig()
    : {};

const pool = new Pool({
    ...databaseConfig,
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000,
    options: '-c statement_timeout=10000 -c idle_in_transaction_session_timeout=30000',
});

// node-pg emits 'error' when an idle client's socket dies (restart, pooler or server closing it). With no
// listener that is an uncaught exception; the pool already discards the client, so logging is enough.
pool.on('error', (error) => {
    log('error', 'db.pool.idle_client_error', { error });
});

export default pool;
