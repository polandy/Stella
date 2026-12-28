// `bun run db:migrate`: the app's own migrate, so the TypeScript half of a migration (ADR-152) runs here too.
import { Database } from 'bun:sqlite';
import { drizzle } from 'drizzle-orm/bun-sqlite';
import { migrate } from '../src/lib/server/db/migrate';

const sqlite = new Database(process.env.DATABASE_PATH ?? './data/stella.db', { create: true });
sqlite.exec('PRAGMA foreign_keys = ON;');
migrate(drizzle(sqlite), { migrationsFolder: './drizzle' });
sqlite.close();
