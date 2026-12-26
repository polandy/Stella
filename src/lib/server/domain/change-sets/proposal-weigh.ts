import * as v from 'valibot';
import {
	NEW_PERSON_PREFIX,
	type ChangeAction,
	type ProposedChange
} from '../../../assistant/writes';
import type { JsonCommand } from '../../../commands/commands';
import { readCommand } from '../../commands/parse';
import type { CommandActor } from '../commands/dispatch';
import { type SetMoment } from './change-sets';
import { currentValue } from './expectations';
import { INVERTIBLE_TYPES } from './inverse-schema';
import type { ProposalDeps, ShownChange, ShownEffect, ShownField, Risk } from './proposals';
import {
	afterOf,
	buildRecord,
	CHECK_ID,
	isNew,
	Refused,
	type Built,
	type Context
} from './proposal-records';
import { buildPerson } from './proposal-people';

// Propose, then confirm (docs/dev/02 §2.28.10): a client's changes are worked out against the record and kept for 10 minutes; only their confirmation writes, as one change set.

// Weighs a proposal against the record (docs/dev/02 §2.28.10): who it names, what each change would set and over which value.

export const PlannedSchema = v.object({
	key: v.string(),
	action: v.string(),
	personId: v.string(),
	command: v.optional(v.object({ type: v.picklist(INVERTIBLE_TYPES), payload: v.unknown() })),
	moment: v.optional(v.record(v.string(), v.unknown())),
	expect: v.nullable(v.string()),
	as: v.optional(v.string()),
	onRecord: v.boolean()
});
/** What `weigh` keeps of a change; read back through `PlannedSchema`. */
export type Planned = Omit<v.InferOutput<typeof PlannedSchema>, 'command' | 'moment'> & {
	command?: Omit<JsonCommand, 'id' | 'issuedAt'>;
	moment?: SetMoment;
};

export const REMOVING: readonly ChangeAction[] = [
	'gift_remove',
	'todo_remove',
	'outing_remove',
	'note_remove',
	'yearly_date_remove',
	'contact_remove',
	'relation_remove',
	'circle_leave',
	'tag_remove'
];
const ADDING: readonly string[] = [
	'note.add',
	'gift.add',
	'todo.add',
	'plan.add',
	'circle.join',
	'tag.assign',
	'contact.add'
];
/** Out of the way and back again, which also name somebody no list shows. */
const ARCHIVING: readonly ChangeAction[] = ['person_archive', 'person_restore'];
/** What one change does to a person on record or added in this proposal. */
const build = async (
	deps: ProposalDeps,
	at: Context,
	change: ProposedChange,
	personId: string
): Promise<Built> =>
	(await buildRecord(deps, at, change, personId)) ?? buildPerson(deps, at, change, personId);

async function recordsOf(deps: ProposalDeps, at: Context, personId: string) {
	const { reads } = deps.changeSets;
	if (isNew(personId)) return { gifts: [], plans: [], notes: [], dates: [] };
	const [gifts, plans, notes, dates] = await Promise.all([
		reads.gifts.listForContactVisibleTo(at.viewer, personId),
		reads.plans.listForContactVisibleTo(at.viewer, personId),
		reads.notes.listForContactVisibleTo(at.viewer, personId),
		reads.dates.listForContactVisibleTo(at.viewer, personId)
	]);
	return { gifts, plans, notes, dates };
}

/** The record a change names, which the member must see; null otherwise. */
async function recordNamed(
	deps: ProposalDeps,
	at: Context,
	change: ProposedChange & { personId: string; recordId?: string | undefined }
): Promise<{ title: string; private: boolean } | null> {
	const { recordId, personId } = change;
	if (recordId === undefined) return null;
	const records = await recordsOf(deps, at, personId);
	const own = (one: { visibility: string }) => one.visibility === 'private';
	switch (change.action) {
		case 'gift_given':
		case 'gift_bought':
		case 'gift_remove': {
			const gift = records.gifts.find(({ id }) => id === recordId);
			return gift ? { title: gift.title, private: own(gift) } : null;
		}
		case 'todo_done':
		case 'todo_remove': {
			if (isNew(personId)) return null;
			const todo = await deps.changeSets.reads.todos.findVisibleTo(at.viewer, personId, recordId);
			return todo ? { title: todo.title, private: own(todo) } : null;
		}
		case 'outing_done':
		case 'outing_remove': {
			const plan = records.plans.find(({ id }) => id === recordId);
			return plan ? { title: plan.title, private: own(plan) } : null;
		}
		case 'note_remove': {
			const note = records.notes.find(({ id }) => id === recordId);
			return note ? { title: note.body, private: own(note) } : null;
		}
		case 'yearly_date_remove': {
			const date = records.dates.find(({ id }) => id === recordId);
			return date ? { title: date.label ?? date.kind, private: false } : null;
		}
		default:
			return null;
	}
}

/** The person a change is about: `personIds[0]` of a moment, the new one of a `person_add`. */
const subjectOf = (change: ProposedChange): string =>
	change.action === 'moment_add'
		? (change.personIds[0] ?? '')
		: change.action === 'person_add'
			? `${NEW_PERSON_PREFIX}${change.newKey}`
			: change.personId;

/** Everyone a change names, to be seen or added in this proposal. */
function namedIn(change: ProposedChange): string[] {
	switch (change.action) {
		case 'person_add':
			return [];
		case 'moment_add':
			return change.personIds;
		case 'gift_wish':
		case 'gift_given':
			return [
				change.personId,
				...(change.otherId ? [change.otherId] : []),
				...(change.coGiverIds ?? [])
			];
		case 'relation_set':
		case 'relation_ended':
		case 'relation_remove':
			return [change.personId, change.otherId];
		default:
			return [change.personId];
	}
}

/** A yearly date or contact detail goes beside those on record; a birthday and the school replace theirs. */
function besideOf(command: Built['command']): { date: string | null } | null {
	if (!command) return null;
	const read = readCommand({ ...command, id: CHECK_ID, issuedAt: 0 });
	if (!read.ok) return null;
	const { command: one } = read;
	if (one.type === 'date.add' && one.payload.kind !== 'birthday') return { date: one.payload.date };
	if (one.type === 'field.add' && one.payload.kind !== 'school') return { date: null };
	return null;
}

export async function weigh(
	deps: ProposalDeps,
	actor: CommandActor,
	changes: readonly ProposedChange[],
	today: string
): Promise<{ shown: ShownChange[]; planned: Planned[] }> {
	const viewer = { id: actor.userId, householdId: actor.householdId };
	const { reads, stores } = deps.changeSets;
	const added = new Map<string, string>(
		changes.flatMap((change) =>
			change.action === 'person_add'
				? [
						[
							`${NEW_PERSON_PREFIX}${change.newKey}`,
							[change.firstName, change.lastName].filter(Boolean).join(' ') ||
								(change.nickname ?? '')
						] as const
					]
				: []
		)
	);
	const privateNew = new Set(
		changes.flatMap((one) =>
			one.action === 'person_add' && one.visibility === 'private'
				? [`${NEW_PERSON_PREFIX}${one.newKey}`]
				: []
		)
	);
	const moments = changes.filter((one) => one.action === 'moment_add');
	if (moments.length > 1)
		throw new Refused(
			moments[1]?.key ?? '',
			'one moment per proposal; propose the other one on its own'
		);
	if (added.size !== changes.filter((one) => one.action === 'person_add').length) {
		const twice = changes.find(
			(one, index) =>
				one.action === 'person_add' &&
				changes.findIndex(
					(other) => other.action === 'person_add' && other.newKey === one.newKey
				) !== index
		);
		throw new Refused(twice?.key ?? '', 'the newKey is used twice');
	}
	const directory = await reads.directory.listVisibleTo(viewer);
	const people: Context['people'] = new Map();
	for (const change of changes)
		for (const id of namedIn(change)) {
			if (people.has(id)) continue;
			if (isNew(id)) {
				const name = added.get(id);
				if (name === undefined)
					throw new Refused(change.key, `no person_add of this proposal adds ${id}`);
				people.set(id, { name, private: privateNew.has(id), record: null });
				continue;
			}
			const summary =
				directory.find((one) => one.id === id) ??
				(ARCHIVING.includes(change.action)
					? await stores.contacts.findByIdVisibleTo(viewer, id)
					: null);
			const record = summary ? await reads.facts.recordedPerson(viewer, id) : null;
			if (!summary || !record)
				throw new Refused(change.key, `no person the member sees has the id ${id}`);
			people.set(id, {
				name: summary.displayName,
				private: summary.visibility === 'private',
				record
			});
		}
	for (const [id, name] of added)
		people.set(id, { name, private: privateNew.has(id), record: null });
	const at: Context = { viewer, today, people, added };
	const shown: ShownChange[] = [];
	const planned: Planned[] = [];
	for (const change of changes) {
		const personId = subjectOf(change);
		const built = await build(deps, at, change, personId);
		const record =
			'recordId' in change &&
			change.recordId !== undefined &&
			change.action !== 'contact_set' &&
			change.action !== 'contact_remove'
				? await recordNamed(deps, at, change)
				: undefined;
		if (record === null)
			throw new Refused(
				change.key,
				`no record the member sees has the id ${String(Reflect.get(change, 'recordId'))}`
			);
		const removes = REMOVING.includes(change.action);
		let expect: string | null = null;
		if (built.command && !isNew(personId)) {
			const read = readCommand({ ...built.command, id: CHECK_ID, issuedAt: 0 });
			if (!read.ok) throw new Refused(change.key, 'a value does not fit');
			const now = await currentValue(reads, viewer, read.command);
			if (!now) throw new Refused(change.key, 'this change cannot go into a change set');
			expect = now.current;
		} else if (built.command?.type === 'contact.add') {
			const read = readCommand({ ...built.command, id: CHECK_ID, issuedAt: 0 });
			const now = read.ok ? await currentValue(reads, viewer, read.command) : null;
			expect = now?.current ?? null;
		}
		const type = built.command?.type ?? 'moment.capture';
		const beside = besideOf(built.command);
		const adds = ADDING.includes(type) || beside !== null;
		const takesOff =
			removes || ['gift.markBought', 'gift.markGiven', 'todo.tick', 'plan.done'].includes(type);
		if (takesOff && expect === null && built.command?.type !== 'contact.setJob')
			throw new Refused(change.key, 'nothing on record for it to change');
		const onRecord =
			change.action === 'relation_set' && built.before === change.relation
				? true
				: type === 'contact.restore'
					? expect === null
					: type === 'contact.add'
						? false
						: built.command !== undefined &&
							!takesOff &&
							expect !== null &&
							(beside?.date ? expect === beside.date : adds || expect === afterOf(built.command));
		const before = built.before !== undefined ? built.before : record ? record.title : expect;
		const replaced = type === 'contact.add' || type === 'moment.capture' ? null : before;
		const title = record?.title ?? before;
		const fields: ShownField[] = takesOff
			? [{ name: 'record', before: title, after: removes ? null : title }, ...built.shown.fields]
			: onRecord && beside?.date
				? built.shown.fields.map((one) => ({ ...one, before: one.after }))
				: replaced !== null && (onRecord || !adds)
					? built.shown.fields.map((one, index) =>
							index === 0 && one.before === null ? { ...one, before: replaced } : one
						)
					: built.shown.fields;
		const effects: ShownEffect[] = [
			...(onRecord ? [{ type: 'onRecord' as const }] : []),
			...(type === 'contact.add' && expect
				? [{ type: 'sameName' as const, personIds: expect.split(' ') }]
				: []),
			...built.shown.effects
		];
		const risk: Risk = removes
			? 'removes'
			: takesOff || ARCHIVING.includes(change.action) || (replaced !== null && !adds && !onRecord)
				? 'changes'
				: 'adds';
		const isPrivate =
			change.visibility === 'private' ||
			record?.private === true ||
			people.get(personId)?.private === true ||
			namedIn(change).some((id) => privateNew.has(id));
		shown.push({
			key: change.key,
			action: change.action,
			person: { id: personId, name: people.get(personId)?.name ?? '' },
			fields,
			effects,
			risk,
			...(isPrivate && { private: true as const })
		});
		planned.push({
			key: change.key,
			action: change.action,
			personId,
			...(built.command && { command: built.command }),
			...(built.moment && { moment: { ...built.moment } }),
			expect,
			...(type === 'contact.add' && { as: personId }),
			onRecord
		});
	}
	return { shown, planned };
}
