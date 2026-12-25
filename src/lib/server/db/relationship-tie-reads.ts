import { and, eq, or } from 'drizzle-orm';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import { alias } from 'drizzle-orm/sqlite-core';
import { relationshipVisibleTo } from '../access/query-scoping';
import type { Viewer } from '../access/visibility';
import {
	CURRENT_RELATIONSHIP_STATUS,
	RELATIONSHIP_STATUSES,
	type RelationshipStatus
} from '../../relationships/status';
import { tieReading } from '../../relationships/widowed';
import {
	describeRelationshipFor,
	type RelationshipTieReads,
	type RelationshipView
} from '../domain/relationships/relationships';
import type * as schema from './schema';
import { contact, relationship, relationshipType } from './schema';

// Drizzle adapter for a person's links, scoped by `relationshipVisibleTo` (docs/dev/03 §3.7), labelled from their side by `describeRelationshipFor`.

/** Plain text an import can fill with anything; a link on record holds until ended, so anything unknown reads as `current`. */
const toStatus = (value: string): RelationshipStatus =>
	RELATIONSHIP_STATUSES.includes(value as RelationshipStatus)
		? (value as RelationshipStatus)
		: CURRENT_RELATIONSHIP_STATUS;

export function createDrizzleRelationshipTieReads(
	db: BunSQLiteDatabase<typeof schema>
): RelationshipTieReads {
	return {
		async listForContactVisibleTo(viewer: Viewer, contactId: string): Promise<RelationshipView[]> {
			const fromC = alias(contact, 'from_c');
			const toC = alias(contact, 'to_c');

			const rows = db
				.select({
					id: relationship.id,
					description: relationship.note,
					sinceDate: relationship.sinceDate,
					untilDate: relationship.untilDate,
					parentKind: relationship.parentKind,
					status: relationship.status,
					fromContactId: relationship.fromContactId,
					toContactId: relationship.toContactId,
					fromName: fromC.displayName,
					toName: toC.displayName,
					fromDeceased: fromC.isDeceased,
					toDeceased: toC.isDeceased,
					fromDeathDate: fromC.deathDate,
					toDeathDate: toC.deathDate,
					typeId: relationshipType.id,
					typeKey: relationshipType.key,
					forwardLabel: relationshipType.forwardLabel,
					reverseLabel: relationshipType.reverseLabel,
					category: relationshipType.category,
					symmetric: relationshipType.symmetric,
					sortOrder: relationshipType.sortOrder
				})
				.from(relationship)
				.innerJoin(relationshipType, eq(relationship.typeId, relationshipType.id))
				.innerJoin(fromC, eq(relationship.fromContactId, fromC.id))
				.innerJoin(toC, eq(relationship.toContactId, toC.id))
				.where(
					and(
						or(eq(relationship.fromContactId, contactId), eq(relationship.toContactId, contactId)),
						relationshipVisibleTo(viewer, fromC, toC)
					)
				)
				.orderBy(relationshipType.sortOrder)
				.all();

			return rows.map((row) => {
				const description = describeRelationshipFor(
					contactId,
					{ fromContactId: row.fromContactId, toContactId: row.toContactId },
					{
						id: '',
						householdId: null,
						key: row.typeKey,
						forwardLabel: row.forwardLabel,
						reverseLabel: row.reverseLabel,
						category: row.category,
						symmetric: row.symmetric === 1,
						sortOrder: row.sortOrder
					}
				);
				const otherDisplayName =
					description.otherContactId === row.fromContactId ? row.fromName : row.toName;
				return {
					id: row.id,
					sinceDate: row.sinceDate,
					untilDate: row.untilDate,
					parentKind: row.parentKind,
					status: toStatus(row.status),
					...tieReading(
						row,
						{ isDeceased: row.fromDeceased === 1, deathDate: row.fromDeathDate },
						{ isDeceased: row.toDeceased === 1, deathDate: row.toDeathDate }
					),
					otherContactId: description.otherContactId,
					otherDisplayName,
					otherIsDeceased:
						(description.otherContactId === row.fromContactId
							? row.fromDeceased
							: row.toDeceased) === 1,
					label: description.label,
					typeId: row.typeId,
					typeKey: row.typeKey,
					side: description.side,
					category: description.category,
					description: row.description
				};
			});
		}
	};
}
