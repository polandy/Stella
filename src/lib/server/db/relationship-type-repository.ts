import { and, eq, isNull, or, sql } from 'drizzle-orm';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import { alias } from 'drizzle-orm/sqlite-core';
import { relationshipVisibleTo } from '../access/query-scoping';
import type { Viewer } from '../access/visibility';
import type {
	NewRelationshipType,
	RelationshipTypeFields,
	RelationshipTypeRepository
} from '../domain/relationships/relationship-types';
import type { RelationshipType } from '../domain/relationships/relationships';
import type * as schema from './schema';
import { contact, relationship, relationshipType } from './schema';

// Drizzle adapter for the RelationshipTypeRepository port: the shared built-in types and the household's own.

type TypeRow = {
	id: string;
	householdId: string | null;
	key: string;
	forwardLabel: string;
	reverseLabel: string;
	category: RelationshipType['category'];
	symmetric: number;
	sortOrder: number;
};

const toType = (row: TypeRow): RelationshipType => ({
	id: row.id,
	householdId: row.householdId,
	key: row.key,
	forwardLabel: row.forwardLabel,
	reverseLabel: row.reverseLabel,
	category: row.category,
	symmetric: row.symmetric === 1,
	sortOrder: row.sortOrder
});

/** The built-in set (`household_id` null) plus this household's own; another household's type cannot even be resolved by id, so never stored (docs/dev/03 §3.6). */
const typeUsableBy = (viewer: Viewer) =>
	or(isNull(relationshipType.householdId), eq(relationshipType.householdId, viewer.householdId));

/** One custom type of this household — never a built-in one, whose `household_id` is null. */
const customTypeOf = (viewer: Viewer, typeId: string) =>
	and(eq(relationshipType.id, typeId), eq(relationshipType.householdId, viewer.householdId));

const typeColumns = {
	id: relationshipType.id,
	householdId: relationshipType.householdId,
	key: relationshipType.key,
	forwardLabel: relationshipType.forwardLabel,
	reverseLabel: relationshipType.reverseLabel,
	category: relationshipType.category,
	symmetric: relationshipType.symmetric,
	sortOrder: relationshipType.sortOrder
};

export function createDrizzleRelationshipTypeRepository(
	db: BunSQLiteDatabase<typeof schema>
): RelationshipTypeRepository {
	return {
		async listTypes(viewer: Viewer) {
			return db
				.select(typeColumns)
				.from(relationshipType)
				.where(typeUsableBy(viewer))
				.orderBy(relationshipType.sortOrder, relationshipType.forwardLabel)
				.all()
				.map(toType);
		},

		async getType(viewer: Viewer, typeId: string) {
			const row = db
				.select(typeColumns)
				.from(relationshipType)
				.where(and(eq(relationshipType.id, typeId), typeUsableBy(viewer)))
				.get();
			return row ? toType(row) : null;
		},

		async insertType(type: NewRelationshipType) {
			db.insert(relationshipType)
				.values({ ...type, symmetric: type.symmetric ? 1 : 0 })
				.run();
		},

		async updateTypeVisibleTo(viewer: Viewer, typeId: string, fields: RelationshipTypeFields) {
			// `householdId` in the predicate keeps the built-in set read-only here too, not only in the use-case.
			const changed = db
				.update(relationshipType)
				.set({ ...fields, symmetric: fields.symmetric ? 1 : 0 })
				.where(customTypeOf(viewer, typeId))
				.returning({ id: relationshipType.id })
				.all();
			return changed.length > 0;
		},

		async deleteTypeVisibleTo(viewer: Viewer, typeId: string) {
			const changed = db
				.delete(relationshipType)
				.where(customTypeOf(viewer, typeId))
				.returning({ id: relationshipType.id })
				.all();
			return changed.length > 0;
		},

		async mergeTypeInto(viewer: Viewer, fromId: string, intoId: string) {
			return db.transaction((tx) => {
				const from = tx
					.select({ id: relationshipType.id })
					.from(relationshipType)
					.where(customTypeOf(viewer, fromId))
					.get();
				const into = tx
					.select({ id: relationshipType.id })
					.from(relationshipType)
					.where(and(eq(relationshipType.id, intoId), typeUsableBy(viewer)))
					.get();
				if (!from || !into) return false;
				// Not scoped by visibility: a row left on the type would block its delete; `or ignore` leaves a pair the target already links to go with the delete, as in `contact-merge.ts`.
				tx.run(
					sql`update or ignore relationship set type_id = ${intoId} where type_id = ${fromId} and household_id = ${viewer.householdId}`
				);
				tx.delete(relationship)
					.where(
						and(eq(relationship.typeId, fromId), eq(relationship.householdId, viewer.householdId))
					)
					.run();
				tx.delete(relationshipType).where(customTypeOf(viewer, fromId)).run();
				return true;
			});
		},

		async countRelationshipsOfType(viewer: Viewer, typeId: string) {
			const fromC = alias(contact, 'from_c');
			const toC = alias(contact, 'to_c');
			const rows = db
				.select({ id: relationship.id })
				.from(relationship)
				.innerJoin(fromC, eq(relationship.fromContactId, fromC.id))
				.innerJoin(toC, eq(relationship.toContactId, toC.id))
				.where(and(eq(relationship.typeId, typeId), relationshipVisibleTo(viewer, fromC, toC)))
				.all();
			return rows.length;
		}
	};
}
