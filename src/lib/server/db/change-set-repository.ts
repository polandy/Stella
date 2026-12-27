import { and, eq, isNotNull, isNull, like, lt, or } from 'drizzle-orm';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import * as v from 'valibot';
import type { InverseKeeper, KeptMoment } from '../domain/change-sets/change-sets';
import type { ProposalRepository, StoredProposal } from '../domain/change-sets/proposals';
import type { ChangeSet, ChangeSetRepository } from '../domain/change-sets/store';
import type * as schema from './schema';
import { changeProposal, changeSet, photo } from './schema';

const KeptMomentSchema = v.object({
	entryId: v.string(),
	digest: v.string(),
	contactId: v.string(),
	photos: v.optional(
		v.array(
			v.object({
				sizeBytes: v.nullable(v.number()),
				width: v.nullable(v.number()),
				height: v.nullable(v.number())
			})
		)
	),
	immichAssetIds: v.optional(v.array(v.string()))
});

/** The photo files a stored inverse names. */
const filesIn = (inverse: string): string[] =>
	[...inverse.matchAll(/"(?:filePath|thumbPath|viewPath)":"([^"]+)"/g)].map((found) => found[1]!);

const one = (householdId: string, id: string) =>
	and(eq(changeSet.householdId, householdId), eq(changeSet.id, id));

/** Drizzle adapter for the ChangeSetRepository port; the primary key is the claim. */
export function createDrizzleChangeSetRepository(
	db: BunSQLiteDatabase<typeof schema>
): ChangeSetRepository {
	return {
		async insert(row): Promise<boolean> {
			const taken = db
				.insert(changeSet)
				.values({ ...row, inverse: JSON.stringify(row.inverse) })
				.onConflictDoNothing()
				.returning({ id: changeSet.id })
				.all();
			return taken.length > 0;
		},

		async find(householdId, id): Promise<ChangeSet | null> {
			const row = db.select().from(changeSet).where(one(householdId, id)).get();
			if (!row) return null;
			const { moment: _kept, inverse, ...rest } = row;
			return { ...rest, inverse: JSON.parse(inverse) };
		},

		async markUndone(householdId, id, at): Promise<void> {
			db.update(changeSet).set({ undoneAt: at }).where(one(householdId, id)).run();
		},

		async filesOnlyKeptBefore(at): Promise<string[]> {
			const kept = db
				.select({ inverse: changeSet.inverse, createdAt: changeSet.createdAt })
				.from(changeSet)
				.where(like(changeSet.inverse, '%"filePath":%'))
				.all();
			const filesOf = (sets: typeof kept) => new Set(sets.flatMap((set) => filesIn(set.inverse)));
			const later = filesOf(kept.filter((set) => set.createdAt >= at));
			return [...filesOf(kept.filter((set) => set.createdAt < at))].filter((file) => {
				const named = [photo.filePath, photo.thumbPath, photo.viewPath].map((path) =>
					eq(path, file)
				);
				const isShown = db
					.select({ id: photo.id })
					.from(photo)
					.where(or(...named))
					.get();
				return !isShown && !later.has(file);
			});
		},

		async pruneBefore(at): Promise<number> {
			return db
				.delete(changeSet)
				.where(lt(changeSet.createdAt, at))
				.returning({ id: changeSet.id })
				.all().length;
		}
	};
}

/** Drizzle adapter for the InverseKeeper port. */
export function createDrizzleInverseKeeper(db: BunSQLiteDatabase<typeof schema>): InverseKeeper {
	return {
		async keepInverse(householdId, id, inverse, moment = null): Promise<void> {
			db.update(changeSet)
				.set({ inverse: JSON.stringify(inverse), moment: moment && JSON.stringify(moment) })
				.where(one(householdId, id))
				.run();
		},

		async momentOf(householdId, id): Promise<KeptMoment | null> {
			const row = db
				.select({ moment: changeSet.moment })
				.from(changeSet)
				.where(one(householdId, id))
				.get();
			return row?.moment ? v.parse(KeptMomentSchema, JSON.parse(row.moment)) : null;
		}
	};
}

const proposalOf = (householdId: string, id: string) =>
	and(eq(changeProposal.householdId, householdId), eq(changeProposal.id, id));

/** Drizzle adapter for the ProposalRepository port. */
export function createDrizzleProposalRepository(
	db: BunSQLiteDatabase<typeof schema>
): ProposalRepository {
	return {
		async insert(row): Promise<void> {
			db.insert(changeProposal)
				.values({
					...row,
					changes: JSON.stringify(row.changes),
					items: JSON.stringify(row.items),
					result: row.result === null ? null : JSON.stringify(row.result)
				})
				.run();
		},

		async find(householdId, id): Promise<StoredProposal | null> {
			const row = db.select().from(changeProposal).where(proposalOf(householdId, id)).get();
			if (!row) return null;
			const parse = (text: string): unknown => JSON.parse(text);
			const { changes, items, result } = row;
			return {
				...row,
				changes: parse(changes),
				items: parse(items),
				result: result === null ? null : parse(result)
			};
		},

		async keepResult(householdId, id, result): Promise<boolean> {
			return (
				db
					.update(changeProposal)
					.set({ result: JSON.stringify(result) })
					.where(and(proposalOf(householdId, id), isNull(changeProposal.result)))
					.returning({ id: changeProposal.id })
					.all().length > 0
			);
		},

		async prune(now, keepConfirmedMs): Promise<number> {
			const open = and(isNull(changeProposal.result), lt(changeProposal.expiresAt, now));
			const confirmed = and(
				isNotNull(changeProposal.result),
				lt(changeProposal.createdAt, now - keepConfirmedMs)
			);
			return db
				.delete(changeProposal)
				.where(or(open, confirmed))
				.returning({ id: changeProposal.id })
				.all().length;
		}
	};
}
