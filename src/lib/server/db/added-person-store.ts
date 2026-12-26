import { and, eq, sql } from 'drizzle-orm';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import { contactVisibleTo } from '../access/query-scoping';
import type { AddedPersonStore } from '../domain/contacts/remove-contact';
import type * as schema from './schema';
import { contact as contactTable } from './schema';

// Drizzle adapter for taking a person a change set added away again (docs/dev/02 §2.28.5).

/** `user.self_contact_id` is declared without a foreign key. */
const UNDECLARED_REFERENCES = [{ table: 'user', column: 'self_contact_id' }];

export function createDrizzleAddedPersonStore(
	db: BunSQLiteDatabase<typeof schema>
): AddedPersonStore {
	return {
		async deleteUntouched(viewer, id) {
			return db.transaction((tx) => {
				const own = and(
					eq(contactTable.id, id),
					eq(contactTable.createdBy, viewer.id),
					contactVisibleTo(viewer)
				);
				if (!tx.select({ id: contactTable.id }).from(contactTable).where(own).get()) return false;
				// Read off the schema, so a table added later counts without being listed here.
				const declared = tx.all<{ table: string; column: string }>(
					sql`SELECT m.name AS "table", f."from" AS "column" FROM sqlite_master AS m, pragma_foreign_key_list(m.name) AS f WHERE m.type = 'table' AND f."table" = 'contact'`
				);
				const hangsOn = [...declared, ...UNDECLARED_REFERENCES].some(
					({ table, column }) =>
						tx.all(
							sql`SELECT 1 FROM ${sql.identifier(table)} WHERE ${sql.identifier(column)} = ${id} LIMIT 1`
						).length > 0
				);
				if (hangsOn) return false;
				tx.delete(contactTable).where(own).run();
				return true;
			});
		}
	};
}
