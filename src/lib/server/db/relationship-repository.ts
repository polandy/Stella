import { and, eq, inArray, ne } from 'drizzle-orm';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import { alias } from 'drizzle-orm/sqlite-core';
import { relationshipVisibleTo } from '../access/query-scoping';
import type { Viewer } from '../access/visibility';
import {
	ContradictoryRelationshipError,
	type NewRelationship,
	type RelationshipRepository,
	type RelationshipUpdate
} from '../domain/relationships/relationships';
import { GENERATION_TYPE_KEYS } from '../../relationships/type-keys';
import type * as schema from './schema';
import { contact, relationship, relationshipType } from './schema';

// Drizzle adapter for the RelationshipRepository port: every write asks `relationshipVisibleTo` first (docs/dev/03 §3.7); the lists are read models of their own (tie reads, kinship graph, types and usage).

/** Both endpoints visible (docs/dev/03 §3.7); every write asks first, so a link through a private person is unchangeable and answers as one not there. */
function visibleToViewer(
	db: Pick<BunSQLiteDatabase<typeof schema>, 'select'>,
	viewer: Viewer,
	id: string
): boolean {
	const fromC = alias(contact, 'from_c');
	const toC = alias(contact, 'to_c');
	const row = db
		.select({ id: relationship.id })
		.from(relationship)
		.innerJoin(fromC, eq(relationship.fromContactId, fromC.id))
		.innerJoin(toC, eq(relationship.toContactId, toC.id))
		.where(and(eq(relationship.id, id), relationshipVisibleTo(viewer, fromC, toC)))
		.get();
	return row !== undefined && row !== null;
}

type Tx = Pick<BunSQLiteDatabase<typeof schema>, 'select'>;

/** Refuse a generation link whose flipped pair is stored (docs/dev/02 §2.4), asked inside the write's transaction so two opposite *parent of* links at once cannot both land. */
function refuseFlippedGeneration(
	tx: Tx,
	link: { fromContactId: string; toContactId: string; typeId: string },
	exceptId?: string
): void {
	const flipped = tx
		.select({ id: relationship.id })
		.from(relationship)
		.innerJoin(relationshipType, eq(relationship.typeId, relationshipType.id))
		.where(
			and(
				eq(relationship.fromContactId, link.toContactId),
				eq(relationship.toContactId, link.fromContactId),
				eq(relationship.typeId, link.typeId),
				inArray(relationshipType.key, [...GENERATION_TYPE_KEYS]),
				exceptId === undefined ? undefined : ne(relationship.id, exceptId)
			)
		)
		.get();
	if (flipped) throw new ContradictoryRelationshipError();
}

/** A link as its row; the domain's `description` is the table's `note` (docs/dev/03 §relationship). */
const toRow = (rel: NewRelationship) => ({
	id: rel.id,
	householdId: rel.householdId,
	fromContactId: rel.fromContactId,
	toContactId: rel.toContactId,
	typeId: rel.typeId,
	note: rel.description,
	sinceDate: rel.sinceDate,
	untilDate: rel.untilDate,
	parentKind: rel.parentKind,
	status: rel.status,
	createdBy: rel.createdBy,
	createdAt: rel.createdAt,
	updatedAt: rel.updatedAt
});

export function createDrizzleRelationshipRepository(
	db: BunSQLiteDatabase<typeof schema>
): RelationshipRepository {
	return {
		async exists(fromContactId: string, toContactId: string, typeId: string, exceptId?: string) {
			const row = db
				.select({ id: relationship.id })
				.from(relationship)
				.where(
					and(
						eq(relationship.fromContactId, fromContactId),
						eq(relationship.toContactId, toContactId),
						eq(relationship.typeId, typeId),
						exceptId === undefined ? undefined : ne(relationship.id, exceptId)
					)
				)
				.get();
			return row !== undefined && row !== null;
		},

		async insert(rel: NewRelationship) {
			db.transaction((tx) => {
				refuseFlippedGeneration(tx, rel);
				tx.insert(relationship).values(toRow(rel)).run();
			});
		},

		async insertAll(rels: readonly NewRelationship[]) {
			if (rels.length === 0) return;
			// Row by row so each is measured against those before; a refused row takes the others with it.
			db.transaction((tx) => {
				for (const rel of rels) {
					refuseFlippedGeneration(tx, rel);
					tx.insert(relationship).values(toRow(rel)).run();
				}
			});
		},

		async findVisibleTo(viewer: Viewer, id: string) {
			if (!visibleToViewer(db, viewer, id)) return null;
			const row = db
				.select({
					id: relationship.id,
					fromContactId: relationship.fromContactId,
					toContactId: relationship.toContactId,
					typeId: relationship.typeId,
					parentKind: relationship.parentKind
				})
				.from(relationship)
				.where(eq(relationship.id, id))
				.get();
			return row ?? null;
		},

		async updateVisibleTo(
			viewer: Viewer,
			id: string,
			update: RelationshipUpdate,
			updatedAt: number
		) {
			return db.transaction((tx) => {
				if (!visibleToViewer(tx, viewer, id)) return false;
				if (update.retype) {
					refuseFlippedGeneration(
						tx,
						{ ...update.retype.endpoints, typeId: update.retype.typeId },
						id
					);
				}
				tx.update(relationship)
					.set({
						note: update.description,
						sinceDate: update.sinceDate,
						untilDate: update.untilDate,
						parentKind: update.parentKind,
						status: update.status,
						// A retype can move the row's endpoints: the type decides the stored direction.
						...(update.retype
							? {
									typeId: update.retype.typeId,
									fromContactId: update.retype.endpoints.fromContactId,
									toContactId: update.retype.endpoints.toContactId
								}
							: {}),
						updatedAt
					})
					.where(eq(relationship.id, id))
					.run();
				return true;
			});
		},

		async removeVisibleTo(viewer: Viewer, id: string) {
			if (!visibleToViewer(db, viewer, id)) return false;
			db.delete(relationship).where(eq(relationship.id, id)).run();
			return true;
		},

		async removeAllVisibleTo(viewer: Viewer, ids: readonly string[]) {
			return db.transaction((tx) => {
				const unique = [...new Set(ids)];
				if (!unique.every((id) => visibleToViewer(tx, viewer, id))) return false;
				tx.delete(relationship).where(inArray(relationship.id, unique)).run();
				return true;
			});
		}
	};
}
