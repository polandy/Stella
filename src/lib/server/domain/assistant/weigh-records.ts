import { dayOfInstant } from '../../../dates/today';
import { wantedOf } from '../../../assistant/record-proposals';
import type { Proposal } from '../../../assistant/proposals';
import {
	dateTitleOf,
	findRecords,
	type RecordEntry,
	type RecordKind,
	type RecordStage
} from '../../../assistant/records';
import type { Viewer } from '../../access/visibility';
import type { ImportantDateRepository } from '../dates/important-dates';
import type { GiftRepository } from '../gifts/gifts';
import type { NoteRepository } from '../notes/notes';
import type { PlanRepository } from '../plans/plans';
import type { TodoRepository } from '../todos/todos';

// The records a change to one may mean, read as the member (docs/dev/02 §2.28.13): what they may not see is not there for them.

/** How many done to-dos of a person are looked through when a removal may mean one. */
const DONE_TODOS = 100;

export interface RecordReads {
	gifts: Pick<GiftRepository, 'listForContactVisibleTo'>;
	todos: Pick<TodoRepository, 'listOpenForContactVisibleTo' | 'listStoryPageForContactVisibleTo'>;
	plans: Pick<PlanRepository, 'listForContactVisibleTo'>;
	notes: Pick<NoteRepository, 'listForContactVisibleTo'>;
	dates: Pick<ImportantDateRepository, 'listForContactVisibleTo'>;
}

/** Anniversaries have no label unless somebody wrote one, so their kind's words name them too. */
const ANNIVERSARY_WORDS = 'Hochzeitstag Jahrestag';

const gift = { idea: 'open', bought: 'bought', given: 'done', received: 'done' } as const;

/** One person's records of `kind`; with `done`, the ones already done too. */
export async function entriesOf(
	reads: RecordReads,
	viewer: Viewer,
	contactId: string,
	kind: RecordKind,
	done: boolean
): Promise<RecordEntry[]> {
	const entry = (
		own: Pick<RecordEntry, 'id' | 'title' | 'stage' | 'doneOn'> & { createdAt: number },
		more: Partial<RecordEntry> = {}
	): RecordEntry => ({
		notedOn: dayOfInstant(own.createdAt),
		mine: true,
		author: null,
		also: null,
		...own,
		...more,
		kind
	});
	switch (kind) {
		case 'gift':
			return (await reads.gifts.listForContactVisibleTo(viewer, contactId)).map((one) =>
				entry({ ...one, stage: gift[one.state], doneOn: one.givenOn })
			);
		case 'todo': {
			const open = await reads.todos.listOpenForContactVisibleTo(viewer, contactId);
			const finished = done
				? await reads.todos.listStoryPageForContactVisibleTo(viewer, contactId, {
						limit: DONE_TODOS
					})
				: [];
			return [
				...open.map((one) => entry({ ...one, stage: 'open', doneOn: null })),
				...finished.map((one) => entry({ ...one, stage: 'done' }))
			];
		}
		case 'plan':
			return (await reads.plans.listForContactVisibleTo(viewer, contactId)).map((one) =>
				entry({ ...one, stage: one.doneAt === null ? 'open' : 'done' })
			);
		case 'note':
			return (await reads.notes.listForContactVisibleTo(viewer, contactId)).map((one) => {
				const mine = one.createdBy === viewer.id;
				return entry(
					{ ...one, title: one.body, stage: 'open', doneOn: null },
					{ mine, author: mine ? null : (one.authorName ?? null), also: one.title || null }
				);
			});
		case 'date':
			return (await reads.dates.listForContactVisibleTo(viewer, contactId))
				.filter(({ kind: one }) => one !== 'birthday')
				.map((one) =>
					entry(
						{ ...one, title: dateTitleOf(one), stage: 'open', doneOn: null },
						{
							also: one.label === null && one.kind === 'anniversary' ? ANNIVERSARY_WORDS : null,
							...(one.label === null ? { kindOnly: true as const } : {})
						}
					)
				);
	}
}

const idsOf = ({ person }: Proposal) =>
	person.status === 'known' ? [person.id] : person.candidateIds;

/** The proposals that mean a record, with the records of everyone they may be about and everyone else the member may pick; the others as they were. */
export async function weighRecords(
	reads: RecordReads,
	viewer: Viewer,
	proposals: readonly Proposal[],
	pickable: readonly string[]
): Promise<Proposal[]> {
	const cache = new Map<string, Promise<RecordEntry[]>>();
	const entries = (id: string, kind: RecordKind, withDone: boolean) => {
		const key = `${kind} ${id} ${kind === 'todo' && withDone}`;
		if (!cache.has(key)) cache.set(key, entriesOf(reads, viewer, id, kind, withDone));
		return cache.get(key)!;
	};
	return Promise.all(
		proposals.map(async (proposal) => {
			const wanted = wantedOf(proposal);
			if (!wanted) return proposal;
			const stages: readonly RecordStage[] = wanted.stages;
			const people = [...new Set([...idsOf(proposal), ...pickable])];
			const found = await Promise.all(
				people.map(
					async (id) =>
						[
							id,
							findRecords(
								await entries(id, wanted.kind, stages.includes('done')),
								proposal.text,
								stages,
								wanted.kind
							)
						] as const
				)
			);
			return { ...proposal, found: Object.fromEntries(found) };
		})
	);
}
