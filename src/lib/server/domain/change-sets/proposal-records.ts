import { commandOf, type ItemKind } from '../../../assistant/proposals';
import { startsAsSurprise } from '../../../assistant/gift-surprise';
import {
	ARCHIVED,
	deathValue,
	joinedValues,
	type RecordedPerson
} from '../../../assistant/person-facts';
import { NEW_PERSON_PREFIX, readItem, type ProposedChange } from '../../../assistant/writes';
import type { JsonCommand } from '../../../commands/commands';
import type { Viewer } from '../../access/visibility';
import { readCommand } from '../../commands/parse';
import { type SetMoment } from './change-sets';
import { buildAdded } from './proposal-added';
import type { ProposalDeps, Risk, ShownChange } from './proposals';

// Propose, then confirm (docs/dev/02 §2.28.10): a client's changes are worked out against the record and kept for 10 minutes; only their confirmation writes, as one change set.

// The record actions of a proposal (docs/dev/02 §2.28.10): each change as the command it becomes and what the client is shown.

/** The envelope a command is read with before it is sent; the sent one gets its own id. */
export const CHECK_ID = '00000000000000000000000000';

/** Refuses the whole proposal, naming the change. */
export class Refused extends Error {
	constructor(
		readonly key: string,
		readonly why: string
	) {
		super(`Change ${key}: ${why}`);
		this.name = 'Refused';
	}
}

export const isNew = (id: string) => id.startsWith(NEW_PERSON_PREFIX);

export interface Built {
	shown: Omit<ShownChange, 'key' | 'action' | 'person' | 'risk'> & { risk?: Risk };
	command?: Omit<JsonCommand, 'id' | 'issuedAt'>;
	moment?: SetMoment;
	/** Sent right after `command` under the same key: a booking after its new day. */
	then?: Omit<JsonCommand, 'id' | 'issuedAt'>;
	/** Shown as `before` where the record's value is no plain text. */
	before?: string | null;
}

export interface Context {
	viewer: Viewer;
	today: string;
	people: Map<string, { name: string; private: boolean; record: RecordedPerson | null }>;
	added: Map<string, string>;
	/** The other members' own people, whom a gift somebody gives is kept from. */
	keepFrom: readonly string[];
}

export const field = (
	name: string,
	after: string | null | undefined,
	before: string | null = null
) => (after === undefined ? [] : [{ name, before, after }]);

/** The command an item of *Sort it out* becomes, read the way a proposal is. */
function itemCommand(
	kind: ItemKind,
	personId: string,
	raw: Record<string, unknown>,
	change: ProposedChange,
	today: string
) {
	const item = readItem({ ...raw, kind }, today);
	if (!item) throw new Refused(change.key, 'a value does not fit');
	const proposal = {
		...item,
		key: change.key,
		dated: null,
		person: { status: 'known' as const, id: personId },
		giver: null,
		previous: null
	};
	const {
		id: _id,
		issuedAt: _at,
		...command
	} = commandOf(proposal, personId, {
		id: '',
		issuedAt: 0,
		visibility: change.visibility
	});
	return command;
}

/** Who gives a gift: the recipient or a repeat is no one more; others without a giver give beside the household. */
function giversOf(personId: string, from: string | undefined, together: readonly string[] = []) {
	const giverId = from !== undefined && from !== personId ? from : null;
	const others = [...new Set(together)].filter((id) => id !== personId && id !== giverId);
	const giver =
		giverId !== null
			? { contactId: giverId }
			: others.length > 0
				? { household: true as const }
				: null;
	return { giver, coGivers: others.map((contactId) => ({ contactId })) };
}

/** What the command sets, as `currentValue` would read it once written; null for a change it cannot tell. */
export function afterOf(command: Omit<JsonCommand, 'id' | 'issuedAt'>): string | null {
	const read = readCommand({ ...command, id: CHECK_ID, issuedAt: 0 });
	if (!read.ok) return null;
	const { command: one } = read;
	switch (one.type) {
		case 'field.add':
			return one.payload.kind === 'school' ? one.payload.value : null;
		case 'date.add':
			return one.payload.kind === 'birthday' ? one.payload.date : null;
		case 'contact.birthEstimate':
			return one.payload.year;
		case 'contact.archive':
			return ARCHIVED;
		case 'journal.edit':
			return one.payload.body;
		case 'note.edit':
			return joinedValues([one.payload.body, one.payload.title]);
		case 'contact.describe':
			return one.payload.description;
		case 'contact.setGender':
			return one.payload.gender;
		default:
			return null;
	}
}

/** What a record change does; null for a change on the person itself. */
export async function buildRecord(
	deps: ProposalDeps,
	at: Context,
	change: ProposedChange,
	personId: string
): Promise<Built | null> {
	const person = at.people.get(personId)?.record ?? null;
	const visibility = change.visibility;
	const unseen = (id: string) => {
		if (!at.people.has(id))
			throw new Refused(change.key, `no person the member sees has the id ${id}`);
	};
	switch (change.action) {
		case 'moment_add': {
			const [anchorId = '', ...subjectIds] = change.personIds;
			return {
				shown: {
					fields: [...field('text', change.text), ...field('day', change.day ?? at.today)],
					effects: [{ type: 'keptWith', personIds: change.personIds }]
				},
				moment: {
					body: change.text,
					entryDate: change.day ?? at.today,
					visibility,
					newPeople: [],
					anchorId,
					...(subjectIds.length > 0 && { subjectIds })
				}
			};
		}
		case 'note_add':
			return {
				shown: { fields: field('text', change.text), effects: [] },
				command: itemCommand('note', personId, { text: change.text }, change, at.today)
			};
		case 'school_set': {
			const command = itemCommand('school', personId, { text: change.text }, change, at.today);
			return { shown: { fields: field('school', afterOf(command)), effects: [] }, command };
		}
		case 'birthday_set': {
			const raw = { day: change.day ?? null, age: change.age ?? null };
			const command = itemCommand('birthday', personId, raw, change, at.today);
			return { shown: { fields: field('birthday', afterOf(command)), effects: [] }, command };
		}
		case 'person_died': {
			const day = change.day ?? null;
			if (day !== null && day > at.today) throw new Refused(change.key, 'a day still to come');
			const partner = person?.partner;
			return {
				shown: {
					fields: field('died', day ?? ''),
					effects: partner && !person?.deceased ? [{ type: 'widows', ...partner }] : []
				},
				command: {
					type: 'contact.setDeath',
					payload: { contactId: personId, deceased: true, day }
				},
				before: person ? deathValue(person) : null
			};
		}
		case 'gift_wish':
		case 'gift_given': {
			if (change.action === 'gift_given' && change.recordId !== undefined) {
				const givenOn = change.day ?? at.today;
				return {
					shown: {
						fields: [...field('given', givenOn), ...field('occasion', change.occasion)],
						effects: []
					},
					command: {
						type: 'gift.markGiven',
						payload: {
							contactId: personId,
							giftId: change.recordId,
							givenOn,
							occasion: change.occasion ?? null
						}
					}
				};
			}
			for (const id of [change.otherId, ...(change.coGiverIds ?? [])]) if (id) unseen(id);
			const given = change.action === 'gift_given';
			const day = given ? (change.day ?? at.today) : null;
			const occasion = given ? (change.occasion ?? null) : null;
			const { giver, coGivers } = giversOf(personId, change.otherId, change.coGiverIds);
			const surprise =
				at.keepFrom.includes(personId) &&
				startsAsSurprise({
					hasGiver: giver !== null,
					visibility,
					givenOn: day,
					today: at.today
				});
			return {
				shown: {
					fields: [
						...field('title', change.text ?? ''),
						...field('from', 'contactId' in (giver ?? {}) ? change.otherId : undefined),
						...field(
							'with',
							coGivers.length > 0 ? coGivers.map((one) => one.contactId).join(' ') : undefined
						),
						...field('given', day ?? undefined),
						...field('occasion', occasion ?? undefined)
					],
					effects: surprise ? [{ type: 'surprise' }] : []
				},
				command: {
					type: 'gift.add',
					payload: {
						contactId: personId,
						state: given ? 'given' : 'idea',
						title: change.text ?? '',
						note: null,
						url: null,
						givenOn: day,
						occasion,
						when: null,
						visibility,
						...(surprise && { hiddenFromRecipient: true }),
						giver,
						coGivers
					}
				}
			};
		}
		case 'gift_bought':
			return {
				shown: {
					fields: [...field('place', change.place), ...field('value', change.value?.toString())],
					effects: []
				},
				command: {
					type: 'gift.markBought',
					payload: {
						contactId: personId,
						giftId: change.recordId,
						bought: true,
						storedAt: change.place ?? null,
						...(change.value !== undefined && { value: change.value })
					}
				}
			};
		case 'todo_add':
			return {
				shown: {
					fields: [...field('task', change.text), ...field('due', change.day)],
					effects: []
				},
				command: itemCommand(
					'todo',
					personId,
					{ text: change.text, day: change.day ?? null },
					change,
					at.today
				)
			};
		case 'outing_add':
			return {
				shown: {
					fields: [...field('title', change.text), ...field('date', change.day ?? change.month)],
					effects: []
				},
				command: itemCommand(
					'plan',
					personId,
					{ text: change.text, day: change.day ?? null, month: change.month ?? null },
					change,
					at.today
				)
			};
		case 'yearly_date_add':
			return {
				shown: {
					fields: [
						...field('kind', change.dateKind),
						...field('label', change.dateKind === 'custom' ? change.text : undefined),
						...field('date', change.day)
					],
					effects: []
				},
				command: itemCommand(
					'date',
					personId,
					{ text: change.text ?? change.dateKind, day: change.day, dateKind: change.dateKind },
					change,
					at.today
				)
			};
		case 'todo_done':
			return {
				shown: { fields: [], effects: [] },
				command: { type: 'todo.tick', payload: { contactId: personId, todoId: change.recordId } }
			};
		case 'todo_remove':
			return {
				shown: { fields: [], effects: [] },
				command: { type: 'todo.remove', payload: { contactId: personId, todoId: change.recordId } }
			};
		case 'outing_done':
			return {
				shown: { fields: [], effects: [] },
				command: { type: 'plan.done', payload: { contactId: personId, planId: change.recordId } }
			};
		case 'outing_remove':
			return {
				shown: { fields: [], effects: [] },
				command: { type: 'plan.remove', payload: { contactId: personId, planId: change.recordId } }
			};
		case 'gift_remove':
			return {
				shown: { fields: [], effects: [] },
				command: { type: 'gift.remove', payload: { contactId: personId, giftId: change.recordId } }
			};
		case 'note_remove':
			return {
				shown: { fields: [], effects: [] },
				command: { type: 'note.remove', payload: { contactId: personId, noteId: change.recordId } }
			};
		case 'yearly_date_remove':
			return {
				shown: { fields: [], effects: [] },
				command: { type: 'date.remove', payload: { contactId: personId, dateId: change.recordId } }
			};
		default:
			return buildAdded(deps, at, change, personId);
	}
}
