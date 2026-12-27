import { dayOfInstant } from '../../../dates/today';
import { holdersOf } from '../../../gifts/stock-assign';
import { entryOf, type StockRepository } from '../gifts/stock';
import { wantedOf } from '../../../assistant/record-proposals';
import type { Proposal } from '../../../assistant/proposals';
import {
	dateTitleOf,
	findRecords,
	type RecordEntry,
	type RecordKind,
	type RecordStage,
	GIVER_UNSEEN,
	GIVER_US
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

type GiftReads = RecordReads['gifts']['listForContactVisibleTo'];

export interface RecordReads {
	gifts: Pick<GiftRepository, 'listForContactVisibleTo'>;
	todos: Pick<TodoRepository, 'listOpenForContactVisibleTo' | 'listStoryPageForContactVisibleTo'>;
	plans: Pick<PlanRepository, 'listForContactVisibleTo'>;
	notes: Pick<NoteRepository, 'listForContactVisibleTo'>;
	dates: Pick<ImportantDateRepository, 'listForContactVisibleTo'>;
	stock: Pick<StockRepository, 'listVisibleTo' | 'piecesVisibleTo'>;
}

/** Anniversaries have no label unless somebody wrote one, so their kind's words name them too. */
const ANNIVERSARY_WORDS = 'Hochzeitstag Jahrestag';

const EVERY_STAGE: readonly RecordStage[] = ['open', 'bought', 'done'];

const gift = { idea: 'open', bought: 'bought', given: 'done', received: 'done' } as const;

/** The household's stock as it stands for one person: what is free, whether they hold a piece, whether they have a birthday. */
async function stockFor(
	reads: RecordReads,
	viewer: Viewer,
	contactId: string,
	born: boolean
): Promise<RecordEntry[]> {
	const items = await reads.stock.listVisibleTo(viewer);
	const pieces = await reads.stock.piecesVisibleTo(
		viewer,
		items.map(({ item }) => item.id)
	);
	return items.map((read) => {
		const { id, title, createdAt, free, pieces: own } = entryOf(read, pieces);
		return {
			id,
			title,
			kind: 'stock',
			stage: 'open',
			notedOn: dayOfInstant(createdAt),
			doneOn: null,
			mine: true,
			author: null,
			also: null,
			content: { free, held: holdersOf(own).includes(contactId), born }
		};
	});
}

/** One person's records of `kind`; with `done`, the ones already done too. */
export async function entriesOf(
	reads: RecordReads,
	viewer: Viewer,
	contactId: string,
	kind: RecordKind,
	done: boolean,
	born = false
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
			return (await reads.gifts.listForContactVisibleTo(viewer, contactId)).map((one) => {
				const { note, url, givenOn, occasion, visibility, when, value } = one;
				const content = { note, url, givenOn, occasion, visibility, when, value };
				const givers = giversSaid(one);
				return entry(
					{ ...one, stage: gift[one.state], doneOn: one.givenOn },
					{ content: { ...content, givers, hidden: one.hiddenFromRecipient } }
				);
			});
		case 'todo': {
			const open = await reads.todos.listOpenForContactVisibleTo(viewer, contactId);
			const finished = done
				? await reads.todos.listStoryPageForContactVisibleTo(viewer, contactId, {
						limit: DONE_TODOS
					})
				: [];
			return [
				...open.map(({ dueOn, visibility, ...one }) =>
					entry({ ...one, stage: 'open', doneOn: null }, { content: { dueOn, visibility } })
				),
				...finished.map((one) => entry({ ...one, stage: 'done' }))
			];
		}
		case 'plan':
			return (await reads.plans.listForContactVisibleTo(viewer, contactId)).map((one) => {
				const { note, url, visibility, when } = one;
				const booked = one.bookedAt !== null;
				return entry(
					{ ...one, stage: one.doneAt === null ? 'open' : 'done' },
					{ content: { note, url, visibility, when, booked, hidden: one.hiddenFromPerson } }
				);
			});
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
		case 'stock':
			return stockFor(reads, viewer, contactId, born);
	}
}

/** Who gives a gift so far: the household first, then each by name, or as left or unseen. */
function giversSaid(one: Awaited<ReturnType<GiftReads>>[number]): string[] {
	const named = (name: string | null, left: string | null) => name ?? left ?? GIVER_UNSEEN;
	const first =
		one.giverContactId || one.giverLeftName ? [named(one.giverName, one.giverLeftName)] : [];
	const beside = one.coGivers.map(({ name, leftName }) => named(name, leftName));
	return [...(one.giverIsHousehold ? [GIVER_US] : []), ...first, ...beside];
}

const idsOf = ({ person }: Proposal) =>
	person.status === 'known' ? [person.id] : person.candidateIds;

/** The proposals that mean a record, with the records of everyone they may be about and everyone else the member may pick; the others as they were. */
export async function weighRecords(
	reads: RecordReads,
	viewer: Viewer,
	proposals: readonly Proposal[],
	pickable: readonly string[],
	hasBirthday: (contactId: string) => Promise<boolean> = async () => false
): Promise<Proposal[]> {
	const cache = new Map<string, Promise<RecordEntry[]>>();
	const entries = (id: string, kind: RecordKind, withDone: boolean) => {
		const key = `${kind} ${id} ${kind === 'todo' && withDone}`;
		if (!cache.has(key))
			cache.set(
				key,
				(kind === 'stock' ? hasBirthday(id) : Promise.resolve(false)).then((born) =>
					entriesOf(reads, viewer, id, kind, withDone, born)
				)
			);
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
			const hiddenTitles = await Promise.all(
				people.map(async (id) => {
					if (wanted.kind !== 'gift' && wanted.kind !== 'plan') return [id, []] as const;
					const all = await entries(id, wanted.kind, true);
					const fitting = findRecords(all, proposal.text, EVERY_STAGE, wanted.kind);
					const titles = fitting.filter((one) => one.content?.hidden).map(({ title }) => title);
					return [id, titles] as const;
				})
			);
			const hidden = hiddenTitles.filter(([, titles]) => titles.length > 0);
			return {
				...proposal,
				found: Object.fromEntries(found),
				...(hidden.length > 0 && { hiddenTitles: Object.fromEntries(hidden) })
			};
		})
	);
}
