import type { Viewer } from '../../src/lib/server/access/visibility';
import type { RecordReads } from '../../src/lib/server/domain/assistant/weigh-records';
import { NO_GIVER } from '../../src/lib/server/domain/gifts/gifts';
import { NO_MOMENTS } from '../../src/lib/server/domain/testing/moments';
import type { RecordKind, RecordStage } from '../../src/lib/assistant/records';
import { RECORDS } from './household';

// The household's records as the product reads them; every one is the member's own and shared.

const NOTED_AT = Date.UTC(2026, 9, 3, 12);
const DONE_AT = Date.UTC(2026, 10, 14, 12);
const DONE_ON = '2026-11-14';
const GIFT_STATES = { open: 'idea', bought: 'bought', done: 'given' } as const;

const rowsOf = (contactId: string, kind: RecordKind, createdBy: string) =>
	RECORDS.flatMap(({ of, kind: one, title, stage = 'open', on = '' }, index) =>
		of === contactId && one === kind
			? [
					{
						stage,
						title,
						on,
						row: {
							id: `r${index}`,
							contactId,
							createdBy,
							visibility: 'shared' as const,
							createdAt: NOTED_AT,
							updatedAt: NOTED_AT
						}
					}
				]
			: []
	);
const doneOf = (stage: RecordStage, by: string) =>
	stage === 'done'
		? { doneAt: DONE_AT, doneOn: DONE_ON, doneBy: by }
		: { doneAt: null, doneOn: null, doneBy: null };

/** What the household has bought ahead: the cases hand pieces of these out. */
const STOCK_ON_RECORD = {
	listVisibleTo: async (viewer: Viewer) =>
		['Lego-Set', 'Puzzle', 'Kerze', 'Brettspiel board game', 'Jojo yo-yo'].map((title, index) => ({
			item: {
				id: `s${index}`,
				householdId: viewer.householdId,
				createdBy: viewer.id,
				visibility: 'shared' as const,
				title,
				note: null,
				url: null,
				value: null,
				count: 3,
				ageFrom: null,
				ageTo: null,
				boughtOn: null,
				boughtAt: null,
				storedAt: null,
				ean: null,
				description: null,
				createdAt: 0,
				updatedAt: 0
			},
			hidden: 0,
			assigned: 0,
			given: 0,
			photoId: null
		})),
	piecesVisibleTo: async () => []
};
export const recordReads: RecordReads = {
	...NO_MOMENTS,
	moments: {
		...NO_MOMENTS.moments,
		journal: {
			listForContactVisibleTo: async (viewer, contactId) =>
				rowsOf(contactId, 'moment', viewer.id).map(({ row, title, on }) => ({
					...row,
					subjectIds: [contactId],
					entryDate: on,
					title: null,
					body: title ?? ''
				}))
		}
	},
	stock: STOCK_ON_RECORD,
	gifts: {
		listForContactVisibleTo: async (viewer, contactId) =>
			rowsOf(contactId, 'gift', viewer.id).map(({ row, title, stage }) => ({
				...row,
				...NO_GIVER,
				coGivers: [],
				stockPhotoId: null,
				hiddenFromRecipient: false,
				state: GIFT_STATES[stage],
				title: title ?? '',
				note: null,
				url: null,
				givenOn: stage === 'done' ? DONE_ON : null,
				occasion: null,
				when: null,
				whenCheckedOn: null,
				groupId: null,
				storedAt: null,
				value: null,
				stockItemId: null
			}))
	},
	todos: {
		listOpenForContactVisibleTo: async (viewer, contactId) =>
			rowsOf(contactId, 'todo', viewer.id)
				.filter(({ stage }) => stage !== 'done')
				.map(({ row, title, stage }) => ({
					...row,
					title: title ?? '',
					dueOn: null,
					...doneOf(stage, viewer.id)
				})),
		listStoryPageForContactVisibleTo: async (viewer, contactId, { limit }) =>
			rowsOf(contactId, 'todo', viewer.id)
				.filter(({ stage }) => stage === 'done')
				.slice(0, limit)
				.map(({ row, title }) => ({
					...row,
					title: title ?? '',
					dueOn: null,
					doneAt: DONE_AT,
					doneOn: DONE_ON,
					doneBy: viewer.id
				}))
	},
	plans: {
		listForContactVisibleTo: async (viewer, contactId) =>
			rowsOf(contactId, 'plan', viewer.id).map(({ row, title, stage }) => ({
				...row,
				hiddenFromPerson: false,
				title: title ?? '',
				note: null,
				url: null,
				when: null,
				bookedAt: null,
				bookedBy: null,
				...doneOf(stage, viewer.id),
				momentId: null
			}))
	},
	notes: {
		listForContactVisibleTo: async (viewer, contactId) =>
			rowsOf(contactId, 'note', viewer.id).map(({ row, title }) => ({
				...row,
				title: null,
				body: title ?? '',
				isPinned: false
			}))
	},
	dates: {
		listForContactVisibleTo: async (_viewer, contactId) =>
			rowsOf(contactId, 'date', '').map(({ row, title }) => ({
				id: row.id,
				contactId,
				kind: title === null ? 'anniversary' : 'custom',
				label: title,
				date: '--06-12',
				recursYearly: true,
				remind: true,
				createdAt: row.createdAt,
				updatedAt: row.updatedAt
			}))
	}
};

/** No stock: these cases read none. */
export const NO_STOCK = {
	stock: {
		listVisibleTo: async () => [],
		findVisibleTo: async () => null,
		piecesVisibleTo: async () => []
	},
	directory: { listVisibleTo: async () => [] },
	ownPeople: { membersOwnPeople: async () => [] },
	gifts: { listForContactVisibleTo: async () => [] },
	notes: { listForContactVisibleTo: async () => [] },
	ties: { listForContactVisibleTo: async () => [] }
};
