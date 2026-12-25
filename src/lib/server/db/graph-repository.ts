import { eq } from 'drizzle-orm';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import { alias } from 'drizzle-orm/sqlite-core';
import { deriveKinshipEdges } from '../../graph/model/kinship-edges';
import type { GraphEdge, GraphModel, GraphNode } from '../../graph/model/types';
import {
	circleColumnsVisibleTo,
	contactVisibleTo,
	membershipVisibleTo,
	relationshipVisibleTo
} from '../access/query-scoping';
import type { Viewer } from '../access/visibility';
import type { VisibleFamily, VisibleFamilySource } from '../domain/relationships/family';
import { kinshipGraphOf } from '../../kinship/graph-of';
import { variantFor } from '../../kinship/kinship';
import { FORMER_RELATIONSHIP_STATUS, WIDOWED_READING } from '../../relationships/status';
import { tieReading } from '../../relationships/widowed';
import type { ParentKind } from '../../relationships/parent-kinds';
import { kinshipBirthDate } from './kinship-graph-read';
import type * as schema from './schema';
import { circle, circleMembership, contact, relationship, relationshipType } from './schema';

// The whole visible graph in one slim snapshot (docs/dev/04 §4.11), explored client-side and never carrying full records; an edge only when both ends are visible, so inferred kinship never names a person the viewer may not see.

const LEADING_YEAR = /^(\d{4})/;

/** `{ [field]: year }` where the date starts with a whole year, else nothing. */
function yearField(field: 'born' | 'died', date: string | null): { born?: number; died?: number } {
	const year = date ? LEADING_YEAR.exec(date)?.[1] : undefined;
	return year ? { [field]: Number(year) } : {};
}

export interface GraphRepository extends VisibleFamilySource {
	loadVisibleGraph(viewer: Viewer): Promise<GraphModel>;
}

export function createDrizzleGraphRepository(
	db: BunSQLiteDatabase<typeof schema>
): GraphRepository {
	// One read serves both the drawing and the kinship engine: the person page needs both in one request.
	async function loadVisibleGraphWithKinship(viewer: Viewer): Promise<VisibleFamily> {
		const contactRows = db
			.select({
				id: contact.id,
				label: contact.displayName,
				deceased: contact.isDeceased,
				avatarPhotoId: contact.avatarPhotoId,
				gender: contact.gender,
				birthDate: contact.birthDate,
				birthDatePrecision: contact.birthDatePrecision,
				deathDate: contact.deathDate,
				kinshipBirthDate,
				visibility: contact.visibility,
				firstName: contact.firstName
			})
			.from(contact)
			.where(contactVisibleTo(viewer))
			.all();

		const nodes: GraphNode[] = contactRows.map((r) => ({
			id: r.id,
			kind: 'person',
			label: r.label,
			deceased: r.deceased === 1,
			avatarPhotoId: r.avatarPhotoId,
			// Only how a role word is worded travels, not the gender as somebody typed it.
			wording: variantFor(r),
			shortName: r.firstName?.trim() || r.label,
			...(r.visibility === 'private' ? { private: true as const } : {}),
			// A printed tree's years (docs/dev/02 §2.7); a year worked out from an age is a guess, and a print would state it as fact.
			...yearField('born', r.birthDatePrecision === 'age' ? null : r.birthDate),
			...yearField('died', r.deathDate)
		}));

		const fromC = alias(contact, 'from_c');
		const toC = alias(contact, 'to_c');
		const relRows = db
			.select({
				id: relationship.id,
				fromContactId: relationship.fromContactId,
				toContactId: relationship.toContactId,
				category: relationshipType.category,
				typeKey: relationshipType.key,
				forwardLabel: relationshipType.forwardLabel,
				symmetric: relationshipType.symmetric,
				status: relationship.status,
				sinceDate: relationship.sinceDate,
				untilDate: relationship.untilDate,
				parentKind: relationship.parentKind
			})
			.from(relationship)
			.innerJoin(relationshipType, eq(relationship.typeId, relationshipType.id))
			.innerJoin(fromC, eq(relationship.fromContactId, fromC.id))
			.innerJoin(toC, eq(relationship.toContactId, toC.id))
			.where(relationshipVisibleTo(viewer, fromC, toC))
			.all();

		const lifeOf = new Map(
			contactRows.map((r) => [r.id, { isDeceased: r.deceased === 1, deathDate: r.deathDate }])
		);
		/** How the tie ended, if it did; both ends are among the visible contacts. */
		const ending = (r: (typeof relRows)[number]): Pick<GraphEdge, 'former' | 'widowed'> => {
			const from = lifeOf.get(r.fromContactId);
			const to = lifeOf.get(r.toContactId);
			if (!from || !to) throw new Error(`relationship ${r.id} has an end that was not read`);
			const { reading } = tieReading(r, from, to);
			if (reading === FORMER_RELATIONSHIP_STATUS) return { former: true };
			return reading === WIDOWED_READING ? { widowed: true } : {};
		};

		const edges: GraphEdge[] = relRows.map((r) => ({
			id: r.id,
			source: r.fromContactId,
			target: r.toContactId,
			kind: 'relationship',
			category: r.category,
			label: r.forwardLabel,
			typeKey: r.typeKey,
			directed: r.symmetric !== 1,
			...ending(r),
			...kindOtherThanBiological(r.parentKind)
		}));

		// Circles become their own node kind and memberships edges (docs/dev/02 §2.4.2), both visibility-scoped.
		const circleRows = db
			.select({ id: circle.id, name: circle.name, visibility: circle.visibility })
			.from(circle)
			.where(circleColumnsVisibleTo(viewer, circle))
			.all();
		for (const c of circleRows) {
			nodes.push({
				id: c.id,
				kind: 'circle',
				label: c.name,
				...(c.visibility === 'private' ? { private: true as const } : {})
			});
		}

		const membershipRows = db
			.select({
				id: circleMembership.id,
				circleId: circleMembership.circleId,
				contactId: circleMembership.contactId,
				role: circleMembership.role
			})
			.from(circleMembership)
			.innerJoin(circle, eq(circleMembership.circleId, circle.id))
			.innerJoin(contact, eq(circleMembership.contactId, contact.id))
			.where(membershipVisibleTo(viewer, circle, contact))
			.all();
		for (const m of membershipRows) {
			edges.push({
				id: m.id,
				source: m.circleId,
				target: m.contactId,
				kind: 'membership',
				label: m.role ?? undefined
			});
		}

		const kinship = kinshipGraphOf(
			contactRows.map((r) => ({
				id: r.id,
				displayName: r.label,
				gender: r.gender,
				birthDate: r.kinshipBirthDate,
				isDeceased: r.deceased === 1,
				deathDate: r.deathDate
			})),
			relRows.map((r) => ({
				fromId: r.fromContactId,
				toId: r.toContactId,
				key: r.typeKey,
				status: r.status,
				sinceDate: r.sinceDate,
				untilDate: r.untilDate,
				parentKind: r.parentKind
			}))
		);
		// Derived kinship (docs/dev/02 §2.4.1), drawn once per pair.
		edges.push(...deriveKinshipEdges(kinship));

		return { graph: { nodes, edges }, kinship };
	}

	return {
		loadVisibleGraphWithKinship,
		async loadVisibleGraph(viewer: Viewer): Promise<GraphModel> {
			return (await loadVisibleGraphWithKinship(viewer)).graph;
		}
	};
}

/** A parent link's kind for the graph, which leaves the biological default unsaid. */
function kindOtherThanBiological(kind: ParentKind | null): Pick<GraphEdge, 'parentKind'> {
	return kind === null || kind === 'biological' ? {} : { parentKind: kind };
}
