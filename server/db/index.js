import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../.env') });

if (!process.env.PG_DB_URL) {
  throw new Error('PG_DB_URL is not set in server/.env');
}

export const pool = new Pool({
  connectionString: process.env.PG_DB_URL,
});

export const db = drizzle(pool, { schema });
export * from './schema.js';
