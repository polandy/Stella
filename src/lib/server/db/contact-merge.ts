import { and, eq, inArray, isNotNull, or, sql } from 'drizzle-orm';
import { revealsSurprise } from '../domain/gifts/surprise-group';
import { groupHolders, memberPeople } from './surprise-groups';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import { activityEntry, type ActivityOf } from '../domain/activity/activity';
import { foldedLinkDetails } from '../../relationships/fold';
import { GIFT_STATES, isOpenGift } from '../../gifts/gifts';
import { MENTION_TOKEN_PREFIX } from '../../mentions/mentions';
import { DAY_PRECISIONS } from '../../dates/partial-date';
import { linkAfterMerge } from '../domain/contacts/merge-links';
import {
	MERGE_PLAN,
	MergeWouldHideRecordsError,
	mergeKeepsRecordsInView,
	type MergeSettlement,
	type MergeStep
} from '../domain/contacts/merge-plan';
import {
	birthDateBesideRow,
	birthDateUnderMovedRow,
	type BirthDate,
	type Born,
	type MergeableProfile
} from '../domain/contacts/merge-profile';
import type { Remover } from '../access/visibility';
import { contactMergeableBy } from '../access/query-scoping';
import { keepUnwornCuts } from './cut-turning';
import { replaceSubjectEverywhere } from './journal-subjects';
import type * as schema from './schema';
import {
	activityLog,
	circleMembership,
	contact,
	gift,
	importantDate,
	interaction,
	interactionParticipant,
	relationship,
	relationshipType
} from './schema';

// Runs the domain's merge plan (`domain/contacts/merge-plan.ts`) in one transaction (docs/dev/02 §2.2); `survivor-keeps` is `UPDATE OR IGNORE`, so a colliding row stays on the merged record and goes with it.

type Db = BunSQLiteDatabase<typeof schema>;

interface Merging {
	keepId: string;
	mergedId: string;
	householdId: string;
	updatedAt: number;
}

/** Each link with a third person takes its ends from `linkAfterMerge`, so a symmetric one lands sorted; where the survivor has it already, only its blanks are filled and the merged copy goes. */
function moveLinksInStoredOrder(tx: Db, { keepId, mergedId, updatedAt }: Merging): void {
	const links = tx
		.select({
			id: relationship.id,
			fromContactId: relationship.fromContactId,
			toContactId: relationship.toContactId,
			typeId: relationship.typeId,
			description: relationship.note,
			sinceDate: relationship.sinceDate,
			symmetric: relationshipType.symmetric
		})
		.from(relationship)
		.innerJoin(relationshipType, eq(relationshipType.id, relationship.typeId))
		.where(or(eq(relationship.fromContactId, mergedId), eq(relationship.toContactId, mergedId)))
		.all();

	for (const link of links) {
		const pair = linkAfterMerge(link, { keepId, mergedId }, link.symmetric === 1);
		if (!pair) continue;

		const theirs = tx
			.select({
				id: relationship.id,
				description: relationship.note,
				sinceDate: relationship.sinceDate
			})
			.from(relationship)
			.where(
				and(
					eq(relationship.fromContactId, pair.fromContactId),
					eq(relationship.toContactId, pair.toContactId),
					eq(relationship.typeId, link.typeId)
				)
			)
			.get();
		if (!theirs) {
			tx.update(relationship)
				.set({ fromContactId: pair.fromContactId, toContactId: pair.toContactId })
				.where(eq(relationship.id, link.id))
				.run();
			continue;
		}

		const { description, sinceDate } = foldedLinkDetails(theirs, link);
		if (description !== undefined || sinceDate !== undefined) {
			tx.update(relationship)
				.set({ note: description, sinceDate, updatedAt })
				.where(eq(relationship.id, theirs.id))
				.run();
		}
		tx.delete(relationship).where(eq(relationship.id, link.id)).run();
	}
}

/** A link between the two would point at one person once an end moved, which the table refuses, so it goes before anything is repointed. */
function dropLinksBetweenTheTwo(tx: Db, { keepId, mergedId }: Merging): void {
	tx.delete(relationship)
		.where(
			or(
				and(eq(relationship.fromContactId, keepId), eq(relationship.toContactId, mergedId)),
				and(eq(relationship.fromContactId, mergedId), eq(relationship.toContactId, keepId))
			)
		)
		.run();
}

/** Drop the merged record's membership of a circle the survivor is already in. */
function dropMembershipsSurvivorHas(tx: Db, { keepId, mergedId }: Merging): void {
	const keepCircles = tx
		.select({ circleId: circleMembership.circleId })
		.from(circleMembership)
		.where(eq(circleMembership.contactId, keepId))
		.all()
		.map((row) => row.circleId);

	for (const circleId of keepCircles) {
		tx.delete(circleMembership)
			.where(and(eq(circleMembership.contactId, mergedId), eq(circleMembership.circleId, circleId)))
			.run();
	}
}

const OPEN_GIFT_STATES = GIFT_STATES.filter(isOpenGift);

/** One open idea per person in a group: the merged record's copy goes its own way. */
function unlinkMergedDuplicateGroupIdeas(tx: Db, merging: Merging): void {
	const { keepId, mergedId } = merging;
	const open = (contactId: string) =>
		and(
			eq(gift.contactId, contactId),
			inArray(gift.state, OPEN_GIFT_STATES),
			isNotNull(gift.groupId)
		);
	const keepGroups = tx
		.select({ groupId: gift.groupId })
		.from(gift)
		.where(open(keepId))
		.all()
		.flatMap((row) => (row.groupId ? [row.groupId] : []));
	if (keepGroups.length === 0) return;
	const copies = tx
		.select({ id: gift.id, groupId: gift.groupId })
		.from(gift)
		.where(and(open(mergedId), inArray(gift.groupId, keepGroups)))
		.all();
	for (const copy of copies) {
		if (unlinkingGivesAway(tx, merging, copy.groupId!, copy.id)) continue;
		tx.update(gift).set({ groupId: null }).where(eq(gift.id, copy.id)).run();
	}
}

/** Whether the copy, alone under the survivor, would be seen by a member its group kept it from (§2.25.11). */
function unlinkingGivesAway(
	tx: Db,
	{ keepId, mergedId, householdId }: Merging,
	groupId: string,
	giftId: string
): boolean {
	const survivor = (contactId: string) => (contactId === mergedId ? keepId : contactId);
	const before = groupHolders(tx, householdId, groupId).map((h) => ({
		...h,
		contactId: survivor(h.contactId)
	}));
	const after = before.map((h) => ({ ...h, grouped: h.id !== giftId }));
	return revealsSurprise(before, after, new Set([...memberPeople(tx)].map(survivor)));
}

/** Nobody is a participant of an interaction about themselves (SV-12). */
function dropSurvivorFromOwnInteractions(tx: Db, { keepId }: Merging): void {
	tx.delete(interactionParticipant)
		.where(
			and(
				eq(interactionParticipant.contactId, keepId),
				inArray(
					interactionParticipant.interactionId,
					tx
						.select({ id: interaction.id })
						.from(interaction)
						.where(eq(interaction.contactId, keepId))
				)
			)
		)
		.run();
}

/** The text names the record by id (`src/lib/mentions`), so it has to follow the mention rows. */
function rewriteMentionTokens(tx: Db, { keepId, mergedId }: Merging): void {
	const from = `${MENTION_TOKEN_PREFIX}${mergedId}}`;
	const to = `${MENTION_TOKEN_PREFIX}${keepId}}`;
	tx.run(sql`update note set body = replace(body, ${from}, ${to}) where instr(body, ${from}) > 0`);
	tx.run(
		sql`update journal_entry set body = replace(body, ${from}, ${to}) where instr(body, ${from}) > 0`
	);
}

/** Runs before the profile is written, so the survivor's record still holds only their own birth date. */
function dropMergedBirthdaySurvivorHas(tx: Db, { keepId, mergedId }: Merging): void {
	tx.run(sql`delete from important_date where contact_id = ${mergedId} and kind = 'birthday'
		and (exists (select 1 from contact where id = ${keepId} and birth_date is not null
				and ${inArray(contact.birthDatePrecision, [...DAY_PRECISIONS])})
			or exists (select 1 from important_date where contact_id = ${keepId} and kind = 'birthday'))`);
}

/** The survivor's record where a birthday under Dates, their own or one moving over, overrules the merged profile's birth date. */
function birthDateUnderRows(tx: Db, { keepId, mergedId }: Merging): BirthDate | undefined {
	const born = (id: string): Born => ({
		record: tx
			.select({ birthDate: contact.birthDate, birthDatePrecision: contact.birthDatePrecision })
			.from(contact)
			.where(eq(contact.id, id))
			.get()!,
		rowDates: tx
			.select({ date: importantDate.date })
			.from(importantDate)
			.where(and(eq(importantDate.contactId, id), eq(importantDate.kind, 'birthday')))
			.all()
			.map((row) => row.date)
	});
	const keep = born(keepId);
	const rule = keep.rowDates.length > 0 ? birthDateBesideRow : birthDateUnderMovedRow;
	return rule(keep, born(mergedId));
}

const SETTLEMENTS: Record<MergeSettlement, (tx: Db, merging: Merging) => void> = {
	'move-journal-subjects': (tx, { keepId, mergedId, updatedAt }) =>
		replaceSubjectEverywhere(tx, mergedId, keepId, updatedAt),
	'move-links-in-stored-order': moveLinksInStoredOrder,
	'drop-links-between-the-two': dropLinksBetweenTheTwo,
	'drop-memberships-survivor-has': dropMembershipsSurvivorHas,
	'drop-survivor-from-own-interactions': dropSurvivorFromOwnInteractions,
	'unlink-merged-duplicate-group-ideas': unlinkMergedDuplicateGroupIdeas,
	'drop-givers-of-own-gifts': (tx, { keepId }) =>
		tx
			.update(gift)
			.set({ giverContactId: null })
			.where(and(eq(gift.contactId, keepId), eq(gift.giverContactId, keepId)))
			.run(),
	'drop-repeated-co-givers': (tx) =>
		tx.run(sql`delete from gift_co_giver where contact_id is not null and (
			contact_id = (select contact_id from gift where gift.id = gift_co_giver.gift_id)
			or contact_id = (select giver_contact_id from gift where gift.id = gift_co_giver.gift_id)
			or exists (
				select 1 from gift_co_giver earlier
				where earlier.gift_id = gift_co_giver.gift_id
					and earlier.contact_id = gift_co_giver.contact_id
					and earlier.position < gift_co_giver.position
			)
		)`),
	'rewrite-mention-tokens': rewriteMentionTokens,
	'drop-merged-birthday-survivor-has': dropMergedBirthdaySurvivorHas,
	'turn-merged-cuts': (tx, { mergedId }) => keepUnwornCuts(tx, mergedId, { evenWorn: true })
};

function runStep(tx: Db, step: MergeStep, merging: Merging): void {
	if (step.kind === 'settle') return SETTLEMENTS[step.settle](tx, merging);
	const table = sql.identifier(step.table);
	const column = sql.identifier(step.column);
	const verb = step.onConflict === 'survivor-keeps' ? sql`update or ignore` : sql`update`;
	tx.run(
		sql`${verb} ${table} set ${column} = ${merging.keepId} where ${column} = ${merging.mergedId}`
	);
}

/** Merge `mergedId` into `keepId`, writing `audit` in the same transaction; false when the remover may not (`contactMergeableBy` on both) or they are the same record; throws `MergeWouldHideRecordsError` for a shared record into a private survivor, asked again inside the write. */
export function mergeContacts(
	db: Db,
	remover: Remover,
	input: {
		keepId: string;
		mergedId: string;
		profile: MergeableProfile;
		audit: ActivityOf<'contact.merged'>;
		updatedAt: number;
	}
): boolean {
	if (input.keepId === input.mergedId) return false;

	return db.transaction((tx) => {
		const both = tx
			.select({ id: contact.id, displayName: contact.displayName, visibility: contact.visibility })
			.from(contact)
			.where(
				and(sql`${contact.id} in (${input.keepId}, ${input.mergedId})`, contactMergeableBy(remover))
			)
			.all();
		const keep = both.find((row) => row.id === input.keepId);
		const mergedAway = both.find((row) => row.id === input.mergedId);
		if (!keep || !mergedAway) return false;
		if (!mergeKeepsRecordsInView(keep.visibility, mergedAway.visibility)) {
			throw new MergeWouldHideRecordsError(keep.displayName, mergedAway.displayName);
		}

		// Read before the plan drops the merged record's birthday rows.
		const merging = { ...input, householdId: remover.householdId };
		const keptBirthDate = birthDateUnderRows(tx, merging);

		for (const step of MERGE_PLAN) runStep(tx, step, merging);

		tx.update(contact)
			.set({
				...input.profile,
				...keptBirthDate,
				isDeceased: input.profile.isDeceased ? 1 : 0,
				updatedAt: input.updatedAt
			})
			.where(eq(contact.id, input.keepId))
			.run();
		// A cut the survivor no longer wears after the merge stays theirs as a photo (concept §5.2).
		keepUnwornCuts(tx, input.keepId);

		// The merged record is empty by now; deleting it can take nothing with it.
		tx.delete(contact).where(eq(contact.id, input.mergedId)).run();
		tx.insert(activityLog).values(activityEntry(input.audit)).run();
		return true;
	});
}
