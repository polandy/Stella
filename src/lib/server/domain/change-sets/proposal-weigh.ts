import * as v from 'valibot';
import {
	NEW_PERSON_PREFIX,
	type ChangeAction,
	type ProposedChange
} from '../../../assistant/writes';
import type { JsonCommand } from '../../../commands/commands';
import { createTranslator } from '../../../i18n/translate';
import { readCommand } from '../../commands/parse';
import type { CommandActor } from '../commands/dispatch';
import { type SetMoment } from './change-sets';
import { currentValue } from './expectations';
import { INVERTIBLE_TYPES } from './inverse-schema';
import type { ProposalDeps, ShownChange, ShownEffect, ShownField, Risk } from './proposals';
import { buildRecord, isNew, Refused, type Built, type Context } from './proposal-records';
import { buildOwn } from './proposal-own';
import { afterOf, CHECK_ID } from './proposal-after';
import { recordNamed } from './proposal-named';
import { buildPerson } from './proposal-people';
import { peopleToKeepFrom } from '../shared/idea-on-person';

// Propose, then confirm (docs/dev/02 §2.28.10): a client's changes are worked out against the record and kept for 10 minutes; only their confirmation writes, as one change set.

// Weighs a proposal against the record (docs/dev/02 §2.28.10): who it names, what each change would set and over which value.

export const PlannedSchema = v.object({
	key: v.string(),
	action: v.string(),
	personId: v.string(),
	command: v.optional(v.object({ type: v.picklist(INVERTIBLE_TYPES), payload: v.unknown() })),
	moment: v.optional(v.record(v.string(), v.unknown())),
	then: v.optional(v.object({ type: v.picklist(INVERTIBLE_TYPES), payload: v.unknown() })),
	expect: v.nullable(v.string()),
	as: v.optional(v.string()),
	onRecord: v.boolean()
});
/** What `weigh` keeps of a change; read back through `PlannedSchema`. */
export type Planned = Omit<v.InferOutput<typeof PlannedSchema>, 'command' | 'moment' | 'then'> & {
	then?: Omit<JsonCommand, 'id' | 'issuedAt'>;
	command?: Omit<JsonCommand, 'id' | 'issuedAt'>;
	moment?: SetMoment;
};

export const REMOVING: readonly ChangeAction[] = [
	'gift_remove',
	'todo_remove',
	'outing_remove',
	'note_remove',
	'moment_remove',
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
	'circle.create',
	'tag.assign',
	'contact.add',
	'interaction.log',
	'giftGroup.add',
	'stock.add',
	'stock.assign'
];
/** These need their record still to be open. */
const EDITING: readonly ChangeAction[] = [
	'gift_assign',
	'gift_change',
	'todo_change',
	'outing_change',
	'outing_book',
	'stock_give',
	'moment_change',
	'note_change',
	'circle_rename'
];
/** A correction, even where nothing is on record yet. */
const CORRECTING: readonly ChangeAction[] = ['describe', 'gender_set'];
/** Out of the way and back again, which also name somebody no list shows. */
const ARCHIVING: readonly ChangeAction[] = ['person_archive', 'person_restore'];
/** What one change does to a person on record or added in this proposal. */
const build = async (
	deps: ProposalDeps,
	at: Context,
	change: ProposedChange,
	personId: string
): Promise<Built> =>
	(await buildOwn(deps, at, change, personId)) ??
	(await buildRecord(deps, at, change, personId)) ??
	buildPerson(deps, at, change, personId);

/** The person a change is about: `personIds[0]` of a moment, the new one of a `person_add`. */
const subjectOf = (change: ProposedChange): string => {
	switch (change.action) {
		case 'moment_add':
		case 'gift_group':
			return change.personIds[0] ?? '';
		case 'person_add':
			return `${NEW_PERSON_PREFIX}${change.newKey}`;
		// A present for the stock and a circle made or renamed are about nobody.
		case 'stock_add':
		case 'circle_create':
		case 'circle_rename':
			return '';
		default:
			return change.personId;
	}
};

/** Everyone a change names, to be seen or added in this proposal. */
function namedIn(change: ProposedChange): string[] {
	switch (change.action) {
		case 'person_add':
		case 'stock_add':
		case 'circle_create':
		case 'circle_rename':
			return [];
		case 'moment_add':
			return change.personIds;
		case 'gift_group':
			return [
				...change.personIds,
				...(change.otherId ? [change.otherId] : []),
				...(change.coGiverIds ?? [])
			];
		case 'gift_assign':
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
	const keepFrom = await peopleToKeepFrom(deps.ownPeople, viewer);
	const t = createTranslator(actor.locale);
	const at: Context = { viewer, today, t, people, added, keepFrom };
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
		if (
			(takesOff || EDITING.includes(change.action)) &&
			expect === null &&
			built.command?.type !== 'contact.setJob'
		)
			throw new Refused(change.key, 'nothing on record for it to change');
		const onRecord =
			change.action === 'relation_set' && built.before === change.relation
				? true
				: type === 'contact.restore'
					? expect === null
					: // A free piece's title says it can be taken, not that it was.
						// A code the stock holds raises that item: an addition too.
						type === 'contact.add' || type === 'stock.add' || type === 'stock.assign'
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
			: takesOff ||
				  ARCHIVING.includes(change.action) ||
				  CORRECTING.includes(change.action) ||
				  (replaced !== null && !adds && !onRecord)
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
			...(built.then && { then: built.then }),
			expect,
			...(type === 'contact.add' && { as: personId }),
			onRecord
		});
	}
	return { shown, planned };
}
