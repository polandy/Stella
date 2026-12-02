import { TransactionRollbackError } from 'drizzle-orm';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import type { UnitOfWork } from '../domain/unit-of-work';
import type * as schema from './schema';

// One SQLite transaction around a use case (docs/dev/04 §4.9). bun:sqlite is synchronous and the adapters resolve at once, so no request runs between the use case's writes. Repositories that open their own `db.transaction` inside it become savepoints.

type Db = BunSQLiteDatabase<typeof schema>;
type Sqlite = { exec(sql: string): unknown };

const made = new WeakMap<Db, UnitOfWork>();

export function createSqliteUnitOfWork(db: Db, sqlite: Sqlite): UnitOfWork {
	const existing = made.get(db);
	if (existing) return existing;

	let open = false;
	let savepoints = 0;

	const outer = db.transaction.bind(db) as (...args: unknown[]) => unknown;
	(db as { transaction: unknown }).transaction = (
		callback: (tx: unknown) => unknown,
		...rest: unknown[]
	) => {
		if (!open) return outer(callback, ...rest);
		const name = `uow_${++savepoints}`;
		sqlite.exec(`SAVEPOINT ${name}`);
		try {
			const tx = Object.create(db, {
				rollback: {
					value: () => {
						throw new TransactionRollbackError();
					}
				}
			});
			const result = callback(tx);
			sqlite.exec(`RELEASE ${name}`);
			return result;
		} catch (err) {
			sqlite.exec(`ROLLBACK TO ${name}`);
			sqlite.exec(`RELEASE ${name}`);
			throw err;
		}
	};

	const uow: UnitOfWork = {
		async run(work) {
			if (open) return work();
			sqlite.exec('BEGIN IMMEDIATE');
			open = true;
			try {
				const result = await work();
				sqlite.exec('COMMIT');
				return result;
			} catch (err) {
				sqlite.exec('ROLLBACK');
				throw err;
			} finally {
				open = false;
				savepoints = 0;
			}
		}
	};
	made.set(db, uow);
	return uow;
}
