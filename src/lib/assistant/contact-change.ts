import type { ContactFieldKind } from '../people/contact-fields';
import type { Job } from '../people/job';
import {
	CONTACT_KINDS,
	contactValueAs,
	isSameService,
	sameContact,
	type ContactKind,
	type ContactRemoval,
	type ContactValue
} from './contact-values';
import type { PersonChange, PersonField, Picks } from './person-change';
import { JOB_PARTS, joinedValues, type RecordedField, type RecordedPerson } from './person-facts';

// What a contact change shows and sends, given the record and the member's choices (docs/dev/02 §2.28.11).

export const isRemoval = (action: string): boolean => action.endsWith('.remove');
/** Whether an action sets a way to reach somebody or their job, which may be new or replace one. */
export const isContactAction = (action: string): boolean =>
	CONTACT_KINDS.some((kind) => action === `${kind}.set`);

type FieldKind = Exclude<ContactKind, 'job'>;
const isContactKind = (kind: string | undefined): kind is ContactKind =>
	CONTACT_KINDS.some((one) => one === kind);
const isReachable = (kind: ContactFieldKind): kind is FieldKind => isContactKind(kind);

/** A value of a kind on record: a field of the person's own, or a home they share. */
interface OnRecord {
	id: string;
	value: string;
	label: string | null;
	kind: FieldKind;
	/** The others the member sees there; null for a field of the person's own. */
	livesWith: string[] | null;
	unnamed?: boolean;
}

/** The *which* choice's answer that changes nothing on record. */
export const ADD_FURTHER = 'add';
export type HomeScope = 'only' | 'everyone';

const own = ({ id, value, label, kind, unnamed = false }: RecordedField): OnRecord[] =>
	isReachable(kind) ? [{ id, value, label, kind, livesWith: null, unnamed }] : [];

/** Every value of `kind` on record; only the profile of the same service answers to a social one. */
function valuesOf(person: RecordedPerson, kind: FieldKind, label: string | null): OnRecord[] {
	const fields = person.fields
		.flatMap(own)
		.filter((one) => one.kind === kind)
		.filter((one) => kind !== 'social' || isSameService(one.label, label));
	const homes = kind === 'address' ? person.homes : [];
	return [
		...fields,
		...homes.map(({ id, value, label, livesWith }) => ({ id, value, label, kind, livesWith }))
	];
}

const optionsOf = (values: readonly OnRecord[]) =>
	values
		.filter((one) => !one.unnamed)
		.map(({ id, value, label }) => ({
			value: id,
			label: label ? `${label}: ${value}` : value
		}));

const same = (a: string, b: string | null) => sameContact('custom', a, b ?? '');

function jobChange(
	told: Pick<ContactValue, 'jobTitle' | 'company'>,
	person: Job,
	picks: Picks
): PersonChange {
	const parts = JOB_PARTS.filter((part) => told[part] !== null);
	const fields: PersonField[] = parts.map((name) => ({
		name,
		before: person[name],
		after: picks.text(name) ?? told[name] ?? '',
		edit: 'text'
	}));
	const blocked = fields.some(({ after }) => !after.trim())
		? 'empty'
		: parts.every((part, i) => same(fields[i]?.after ?? '', person[part]))
			? 'onRecord'
			: null;
	return {
		action: 'job.set',
		fields,
		expect: joinedValues(parts.map((part) => person[part])),
		command: blocked
			? null
			: {
					type: 'contact.setJob',
					payload: {
						contactId: picks.contactId,
						...Object.fromEntries(fields.map(({ name, after }) => [name, after.trim()]))
					}
				},
		blocked,
		livesWith: []
	};
}

/** Where a new value goes: over the one on record, over the one picked of several, or beside them. */
function targetOf(values: readonly OnRecord[], after: string, picks: Picks): OnRecord | null {
	const seen = values.find((one) => one.unnamed && sameContact(one.kind, one.value, after));
	// Only shown: the row then says that it is on record already.
	if (seen) return seen;
	const named = values.filter((one) => !one.unnamed);
	if (values.length < 2) return named[0] ?? null;
	const which = picks.choice('which');
	return named.find((one) => one.id === which) ?? null;
}

/** A contact detail or a job told of a person. */
export function contactChange(
	told: ContactValue,
	text: string,
	said: string,
	person: RecordedPerson,
	picks: Picks
): PersonChange {
	const { contactId } = picks;
	const picked = picks.choice('contactKind');
	const read =
		isContactKind(picked) && picked !== told.kind ? contactValueAs(picked, text, said) : told;
	const kindField: PersonField = {
		name: 'contactKind',
		before: null,
		after: read.kind,
		edit: CONTACT_KINDS.map((value) => ({ value, label: null }))
	};
	const { kind, label } = read;
	if (kind === 'job') {
		const job = jobChange(read, person, picks);
		return { ...job, fields: [...job.fields, kindField] };
	}
	const after = picks.text(kind) ?? read.value;
	const values = valuesOf(person, kind, label);
	const target = targetOf(values, after, picks);
	const fields: PersonField[] = [
		{ name: kind, before: target?.value ?? null, after, edit: 'text' }
	];
	if (values.length > 1)
		fields.push({
			name: 'which',
			before: null,
			after: target?.id ?? ADD_FURTHER,
			edit: [...optionsOf(values), { value: ADD_FURTHER, label: null }]
		});
	const mates = target?.livesWith ?? [];
	const scope: HomeScope = picks.choice('scope') === 'everyone' ? 'everyone' : 'only';
	if (mates.length > 0) {
		const label = person.firstName ?? person.displayName;
		fields.push({
			name: 'scope',
			before: null,
			after: scope,
			edit: (['only', 'everyone'] as const).map((value) => ({ value, label }))
		});
	}
	const value = after.trim();
	const blocked = !value
		? 'empty'
		: values.some((one) => sameContact(kind, one.value, value))
			? 'onRecord'
			: null;
	return {
		action: `${kind}.set`,
		fields: [...fields, kindField],
		expect: target?.value ?? null,
		command: blocked
			? null
			: target === null
				? { type: 'field.add', payload: { contactId, kind, label, value } }
				: target.livesWith === null
					? { type: 'field.edit', payload: { contactId, fieldId: target.id, value } }
					: {
							type: 'home.changeLine',
							payload: {
								contactId,
								homeId: target.id,
								value,
								scope: mates.length > 0 ? scope : 'only'
							}
						},
		blocked,
		livesWith: mates
	};
}

/** A removal with nothing to send: `gone` as nothing is there, or an address others live at too. */
const nothingToRemove = (
	kind: ContactKind,
	blocked: 'gone' | 'sharedHome',
	home: OnRecord | null = null
): PersonChange => ({
	action: `${kind}.remove`,
	fields: home && kind !== 'job' ? [{ name: kind, before: home.value, after: '', edit: null }] : [],
	expect: null,
	command: null,
	blocked,
	livesWith: []
});

/** A contact detail or the job taken off a person; a shared home is left on their page. */
export function contactRemovalChange(
	{ kind, value, label }: ContactRemoval,
	person: RecordedPerson,
	picks: Picks
): PersonChange {
	const { contactId } = picks;
	if (kind === 'job') {
		const parts = JOB_PARTS.filter((part) => person[part]);
		if (parts.length === 0) return nothingToRemove(kind, 'gone');
		return {
			action: 'job.remove',
			fields: parts.map((name) => ({ name, before: person[name], after: '', edit: null })),
			expect: joinedValues(JOB_PARTS.map((part) => person[part])),
			command: { type: 'contact.setJob', payload: { contactId, jobTitle: null, company: null } },
			blocked: null,
			livesWith: []
		};
	}
	const all = kind ? valuesOf(person, kind, label) : person.fields.flatMap(own);
	const named = all
		.filter((one) => !one.unnamed)
		.filter((one) => value === null || sameContact(one.kind, one.value, value));
	const removable = named.filter((one) => one.livesWith === null);
	const target = removable.find((one) => one.id === picks.choice('which')) ?? removable[0];
	if (!target) {
		const home = named[0] ?? null;
		return nothingToRemove(kind ?? 'phone', home ? 'sharedHome' : 'gone', home);
	}
	const fields: PersonField[] = [
		{ name: target.kind, before: target.value, after: '', edit: null }
	];
	if (removable.length > 1)
		fields.push({ name: 'which', before: null, after: target.id, edit: optionsOf(removable) });
	return {
		action: `${target.kind}.remove`,
		fields,
		expect: target.value,
		command: { type: 'field.remove', payload: { contactId, fieldId: target.id } },
		blocked: null,
		livesWith: []
	};
}
