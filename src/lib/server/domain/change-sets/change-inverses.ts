import * as v from 'valibot';
import type { Command, CommandPayloads, CommandType } from '../../../commands/commands';
import { CONTACT_FIELD_KINDS, SINGLE_FIELD_KINDS } from '../../../people/contact-fields';
import type { Viewer } from '../../access/visibility';
import type { Clock } from '../../clock';
import type { IdGenerator } from '../../id';
import { activityRecord, type ActivityOf } from '../activity/activity';
import type { CommandActor, CommandHandlers } from '../commands/dispatch';
import type { ContactField, ContactFieldRepository } from '../contact-fields/contact-fields';
import type { ContactLookup } from '../contacts/contacts';
import type { TakeBackGuard } from '../contacts/profile';
import { undoHomeLine, watchHomeLine } from '../homes/home-undo';
import type { HomeRepository } from '../homes/homes';

// What takes back a command that changes a value instead of adding a record (docs/dev/02 §2.28.5): the old value is put in its place again.

/** The commands that change what stands there. */
export const CHANGE_TYPES = [
	'contact.editName',
	'contact.setJob',
	'contact.setDeath',
	'contact.archive',
	'contact.restore',
	'contact.setBirthday',
	'field.edit',
	'field.remove',
	'home.changeLine'
] as const satisfies readonly CommandType[];
export type ChangeType = (typeof CHANGE_TYPES)[number];
type ChangeCommand = Extract<Command, { type: ChangeType }>;

export const isChange = (command: Command): command is ChangeCommand =>
	CHANGE_TYPES.some((type) => type === command.type);

/** The columns of a person a change replaces, with the time they were written. */
export interface PersonValues {
	displayName: string;
	firstName: string | null;
	lastName: string | null;
	nickname: string | null;
	formerName: string | null;
	withoutLastNameAt: number | null;
	jobTitle: string | null;
	company: string | null;
	isDeceased: boolean;
	deathDate: string | null;
	archivedAt: number | null;
	birthDate: string | null;
	birthDatePrecision: 'full' | 'month_day' | 'year';
	birthYearEstimate: string | null;
	birthdayMuted: boolean;
	updatedAt: number;
}

/** Reads and puts back a person's own columns, past the rules a new value goes through. */
export interface PersonValueStore {
	valuesOf(viewer: Viewer, contactId: string): Promise<PersonValues | null>;
	/** Writes nothing on a person the viewer does not see; `audit` lands in the same transaction. */
	putBack(
		viewer: Viewer,
		contactId: string,
		values: { [K in keyof PersonValues]?: PersonValues[K] | undefined },
		audit: ActivityOf<'contact.renamed'> | null
	): Promise<void>;
}

/** What a change is read, compared and put back through. */
export interface ChangeStores {
	guardTakeBack: TakeBackGuard;
	contacts: ContactLookup;
	fields: ContactFieldRepository;
	persons: PersonValueStore;
	homes: HomeRepository;
	ids: IdGenerator;
}

interface ChangeDeps {
	stores: ChangeStores;
	handlers: CommandHandlers;
	clock: Clock;
}

export const viewerOf = (actor: CommandActor): Viewer => ({
	id: actor.userId,
	householdId: actor.householdId
});

export const nullableText = v.nullable(v.string());
export const Row = { id: v.string(), contactId: v.string(), label: nullableText };
export const Times = { createdAt: v.number(), updatedAt: v.number() };
const Line = { label: nullableText, value: v.string() };
export const Field = v.object({
	...Row,
	...Times,
	kind: v.picklist(CONTACT_FIELD_KINDS),
	value: v.string(),
	meta: nullableText,
	sortOrder: v.number()
});
const Person = v.partial(
	v.object({
		displayName: v.string(),
		firstName: nullableText,
		lastName: nullableText,
		nickname: nullableText,
		formerName: nullableText,
		withoutLastNameAt: v.nullable(v.number()),
		jobTitle: nullableText,
		company: nullableText,
		isDeceased: v.boolean(),
		deathDate: nullableText,
		archivedAt: v.nullable(v.number()),
		birthDate: nullableText,
		birthDatePrecision: v.picklist(['full', 'month_day', 'year']),
		birthYearEstimate: nullableText,
		birthdayMuted: v.boolean(),
		updatedAt: v.number()
	})
);
/** What a change replaced and what it left, for a value rather than an added record. */
export const ChangeSchema = v.variant('of', [
	v.object({ of: v.literal('person'), before: Person, after: Person }),
	/** `after` is null when the field was removed. */
	v.object({ of: v.literal('field'), before: Field, after: v.nullable(Field) }),
	v.object({
		of: v.literal('home'),
		homeId: v.string(),
		before: v.object({ ...Line, updatedAt: v.number() }),
		after: v.object(Line),
		moved: v.array(
			v.object({
				contactId: v.string(),
				createdBy: v.string(),
				createdAt: v.number(),
				field: v.object({ id: v.string(), ...Line })
			})
		)
	})
]);
type Change = v.InferOutput<typeof ChangeSchema>;

/** The columns each change of a person writes; the time goes with every one. */
const COLUMNS = {
	'contact.editName': [
		'displayName',
		'firstName',
		'lastName',
		'nickname',
		'formerName',
		'withoutLastNameAt'
	],
	'contact.setJob': ['jobTitle', 'company'],
	'contact.setDeath': ['isDeceased', 'deathDate'],
	'contact.archive': ['archivedAt'],
	'contact.restore': ['archivedAt'],
	// Day, estimate and switch go back together (ADR-152).
	'contact.setBirthday': ['birthDate', 'birthDatePrecision', 'birthYearEstimate', 'birthdayMuted']
} as const satisfies Partial<Record<ChangeType, readonly (keyof PersonValues)[]>>;

const PERSON_COLUMNS = [...new Set(Object.values(COLUMNS).flat())];

/** The change with the words it is known by, once it is written. */
type Watched = () => Promise<{ recordId: string; title: string; change: Change }>;

function gone(contactId: string): never {
	throw new Error(`A change of ${contactId} wrote what its author cannot read`);
}

/** Reads what `command` is about to change; the answer is called after the write. */
async function watch(
	stores: ChangeStores,
	viewer: Viewer,
	command: ChangeCommand
): Promise<Watched | null> {
	const { contactId } = command.payload;
	switch (command.type) {
		case 'contact.editName':
		case 'contact.setJob':
		case 'contact.setDeath':
		case 'contact.archive':
		case 'contact.restore':
		case 'contact.setBirthday': {
			const { type } = command;
			const read = async () => {
				const values = await stores.persons.valuesOf(viewer, contactId);
				if (!values) return null;
				const columns = [...COLUMNS[type], 'updatedAt'] as const;
				const picked = Object.fromEntries(columns.map((column) => [column, values[column]]));
				return { values, picked: v.parse(Person, picked) };
			};
			const before = await read();
			if (!before) return null;
			return async () => {
				const after = (await read()) ?? gone(contactId);
				const { displayName, jobTitle, company } = after.values;
				const job = [jobTitle, company].filter(Boolean).join(', ');
				return {
					recordId: contactId,
					title: (type === 'contact.setJob' && job) || displayName,
					change: { of: 'person', before: before.picked, after: after.picked }
				};
			};
		}
		case 'field.edit':
		case 'field.remove': {
			const { fieldId } = command.payload;
			const read = () => fieldOf(stores, viewer, contactId, fieldId);
			const before = await read();
			if (!before) return null;
			return async () => {
				const after = await read();
				const title = (after ?? before).value;
				return { recordId: fieldId, title, change: { of: 'field', before, after } };
			};
		}
		case 'home.changeLine': {
			const { homeId } = command.payload;
			const finish = await watchHomeLine(stores, viewer, { contactId, homeId });
			return async () => {
				const { contactId: _person, ...undo } = await finish();
				const own = undo.moved.find((one) => one.contactId === contactId);
				const title = (own?.field ?? undo.after).value;
				return { recordId: homeId, title, change: { of: 'home', ...undo } };
			};
		}
	}
}

async function fieldOf(
	{ fields }: ChangeStores,
	viewer: Viewer,
	contactId: string,
	fieldId: string
): Promise<ContactField | null> {
	const all = await fields.listForContactVisibleTo(viewer, contactId);
	return all.find(({ id }) => id === fieldId) ?? null;
}

/** Puts a changed value back; false, with nothing written, when it says something else since. */
export async function changeBack(
	{ stores, clock }: ChangeDeps,
	actor: CommandActor,
	contactId: string,
	change: Change
): Promise<boolean> {
	const viewer = viewerOf(actor);
	if (change.of === 'home') return undoHomeLine(stores, viewer, { contactId, ...change });
	const values = await stores.persons.valuesOf(viewer, contactId);
	if (!values) return false;
	if (change.of === 'field') {
		const { before, after } = change;
		const now = await fieldOf(stores, viewer, contactId, before.id);
		// Read alike, as a stored row has its keys in the schema's order.
		const asStored = JSON.stringify(now && v.parse(Field, now));
		if (asStored !== JSON.stringify(after)) return false;
		if (now) {
			const { label, value, updatedAt } = before;
			await stores.fields.update(contactId, before.id, { label, value, updatedAt });
			return true;
		}
		const all = await stores.fields.listForContactVisibleTo(viewer, contactId);
		// A school noted since took the place of the removed one.
		const isTaken = all.some(({ kind }) => kind === before.kind);
		if (SINGLE_FIELD_KINDS.includes(before.kind) && isTaken) return false;
		await stores.fields.insert(before);
		return true;
	}
	const { updatedAt: wroteAt, ...after } = change.after;
	const { updatedAt: writtenAt, ...before } = change.before;
	const columns = PERSON_COLUMNS.filter((column) => after[column] !== undefined);
	if (columns.some((column) => values[column] !== after[column])) return false;
	if (values.isDeceased && before.isDeceased === false) {
		await stores.guardTakeBack(viewer, contactId);
	}
	// As with a birth value: the old time only while nothing else changed the person since.
	const updatedAt = values.updatedAt === wroteAt && writtenAt ? writtenAt : clock.now();
	const isRename =
		before.displayName !== undefined &&
		columns.some((column) => column !== 'withoutLastNameAt' && before[column] !== after[column]);
	const { visibility } = (await stores.contacts.findByIdVisibleTo(viewer, contactId)) ?? {};
	const audit =
		isRename && visibility
			? activityRecord(
					{ ids: stores.ids, clock },
					viewer,
					{
						kind: 'contact.renamed',
						contactId,
						from: values.displayName,
						to: before.displayName ?? '',
						visibility
					},
					clock.now()
				)
			: null;
	await stores.persons.putBack(viewer, contactId, { ...before, updatedAt }, audit);
	return true;
}

/** Generic, so that the handler and its payload are known to belong together. */
const apply = <T extends ChangeType>(
	handlers: CommandHandlers,
	actor: CommandActor,
	{ type, payload }: { type: T; payload: CommandPayloads[T] }
) => handlers[type](actor, payload);

/** Applies the change and answers what it replaced. */
export async function writeChange(
	{ stores, handlers }: ChangeDeps,
	actor: CommandActor,
	command: ChangeCommand
) {
	const finish = await watch(stores, viewerOf(actor), command);
	await apply(handlers, actor, command);
	// Nothing to read before means the handler refused, so this is not reached.
	return (finish ?? gone(command.payload.contactId))();
}
