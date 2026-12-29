import { isNewCircleRef } from '../../../assistant/memberships';
import { isNewPersonId } from '../../../assistant/people';
import type { Command, CommandPayloads, CommandType } from '../../../commands/commands';
import { phrase, type Phrase } from '../../../i18n/phrase';
import { TranslatableError } from '../../../i18n/translatable';
import { CommandFailedError, type CommandActor } from '../commands/dispatch';
import type { PhotoShape } from '../journal/written';
import type { UnitOfWork } from '../unit-of-work';
import { currentValue, type ExpectationReads } from './expectations';
import {
	isInvertible,
	readInverses,
	takeBack,
	writeWithInverse,
	type InverseDeps
} from './inverses';
import { TakeBackRefusedError } from '../relationships/take-back-death';
import type { Viewer } from '../../access/visibility';
import type { Logger } from '../../log/logger';
import { deleteLeftFiles } from '../left-files';
import { isSameValue, singleValuesOf, type SingleValue } from './single-values';
import { CHANGE_SET_RETENTION_MS, type ChangeSetRepository } from './store';

// Several commands as one change (docs/dev/02 §2.28.5, ADR-145): the handlers run inside one unit of work, and the set's own key is the claim, so no receipts are written.

/** The most items one set may hold. */
export const MAX_CHANGE_SET_ITEMS = 30;

/** One change of a set. */
export interface ChangeSetItem {
	command: Command;
	/** The *before* the preview showed; null when nothing was there. */
	expect: string | null;
	/** On a `contact.add`: what later items call the person it adds, `new:<key>`; on a `circle.create`, `new-circle:<name>`. */
	as?: string | undefined;
}

/** A moment written inside a set, after its items; it may name a person the set adds by `new:<key>`. */
export type SetMoment = CommandPayloads['moment.capture'];

/** What takes a set's moment back: the entry, and what the save put into it. */
export interface KeptMoment {
	entryId: string;
	digest: string;
	contactId: string;
	/** What the save itself attached; absent for a set's own moment, which has none. */
	photos?: PhotoShape[] | undefined;
	immichAssetIds?: string[] | undefined;
}

type StaleItem = { index: number; current: string | null };
type Items = readonly ChangeSetItem[];

/** What became of a set. */
export type ChangeSetOutcome =
	/** `added`: the id each new person got, by their `new:<key>`. */
	| { status: 'applied'; changeSetId: string; added?: Record<string, string> }
	/** The record says something else now; `current` is null when the value is gone. */
	| { status: 'stale'; items: StaleItem[] }
	/** `index` is the first refused item; 0 when the set as a whole is refused for its id or for being empty. */
	| { status: 'refused'; index: number; reason: Phrase };

/** A record or value of a set that says something else now, or is gone, so undo left it alone. */
export interface KeptItem {
	/** Its place in the set. */
	index: number;
	type: CommandType;
	contactId: string;
	/** The words the set wrote. */
	title: string;
}

/** What became of taking a set back. */
export type UndoOutcome =
	{ status: 'undone'; kept: KeptItem[] } | { status: 'refused'; reason: Phrase };

/** Writes a claimed set's inverse, known only once its items are written, and the moment written with them. */
export interface InverseKeeper {
	keepInverse(
		householdId: string,
		id: string,
		inverse: unknown,
		moment?: KeptMoment | null
	): Promise<void>;
	momentOf(householdId: string, id: string): Promise<KeptMoment | null>;
}

/** Takes a set's moment back while it holds only what the set wrote. */
export interface MomentTakeBack {
	/** `media` takes the photos' files: collected while a transaction is open, deleted after it. */
	removeUntouched(
		actor: CommandActor,
		moment: KeptMoment,
		media: ChangeSetDeps['media']
	): Promise<'removed' | 'changed' | 'gone'>;
}

/** What `applyChangeSet` and `undoChangeSet` need, injected by the composition root. */
export interface ChangeSetDeps extends InverseDeps {
	changeSets: ChangeSetRepository;
	inverses: InverseKeeper;
	moments: MomentTakeBack;
	reads: ExpectationReads;
	uow: UnitOfWork;
	log: Pick<Logger, 'error'>;
}

/** Deletes the sets past their day, then the photo files only they still kept; returns how many sets went. */
export async function pruneChangeSets(
	deps: Pick<ChangeSetDeps, 'changeSets' | 'media' | 'clock' | 'log'>
): Promise<number> {
	const before = deps.clock.now() - CHANGE_SET_RETENTION_MS;
	const files = await deps.changeSets.filesOnlyKeptBefore(before);
	const gone = await deps.changeSets.pruneBefore(before);
	await deleteLeftFiles(deps, files);
	return gone;
}

/** Leaves the unit of work, so that the claim and every write go with it. */
class NothingWritten extends Error {
	constructor(readonly outcome: ChangeSetOutcome) {
		super('The change set was not applied');
		this.name = 'NothingWritten';
	}
}

const refuse = (index: number, reason: Phrase): NothingWritten =>
	new NothingWritten({ status: 'refused', index, reason });

/** The kind of the field `command` names; none for another command or a field not there. */
async function namedFieldKind(
	{ fields }: ChangeSetDeps['stores'],
	viewer: Viewer,
	command: Command
) {
	if (command.type !== 'field.edit' && command.type !== 'field.remove') return undefined;
	const { contactId, fieldId } = command.payload;
	const all = await fields.listForContactVisibleTo(viewer, contactId);
	return all.find(({ id }) => id === fieldId)?.kind;
}

/** The fields a command names a person by, or a circle the set makes; `contactIds` lists several. */
const PERSON_FIELDS = ['contactId', 'targetId', 'circleId'];

/** `command` with every person it names passed through `swap`. */
function withPeople(command: Command, swap: (id: string) => string): Command {
	return JSON.parse(JSON.stringify(command), (key: string, value: unknown) => {
		if (key === 'contactIds' && Array.isArray(value)) return value.map((id) => swap(String(id)));
		return PERSON_FIELDS.includes(key) && typeof value === 'string' ? swap(value) : value;
	});
}

/** Whom `command` names that the set has yet to add. */
function newNamedIn(command: Command): string[] {
	const named: string[] = [];
	withPeople(command, (id) => {
		if (isNewPersonId(id) || isNewCircleRef(id)) named.push(id);
		return id;
	});
	return named;
}

/** Whom `command` writes about: one person, several, or nobody at all. */
function aboutIn({ payload }: Command): string[] {
	if ('recipients' in payload) return payload.recipients.map((one) => one.contactId);
	if ('contactIds' in payload) return payload.contactIds;
	return 'contactId' in payload && payload.contactId ? [payload.contactId] : [];
}

/** Whether `as` fits what a command adds: a person as `new:<key>`, a circle as `new-circle:<name>`. */
const addedBy = (type: CommandType): ((as: string) => boolean) | null =>
	type === 'contact.add' ? isNewPersonId : type === 'circle.create' ? isNewCircleRef : null;

/** The ids the set's new people got, under `added`; nothing when it added nobody. */
function addedIds(inverses: readonly { as?: string | undefined; recordId: string }[]) {
	const added = inverses.flatMap(({ as, recordId }) => (as ? [[as, recordId] as const] : []));
	return added.length > 0 ? { added: Object.fromEntries(added) } : {};
}

/** Every item against the record and the items before it, before the first write; answers their commands. A person out of the member's sight refuses the set rather than read as a changed value. */
async function requireAsExpected(
	{ reads, stores }: Pick<ChangeSetDeps, 'reads' | 'stores'>,
	actor: CommandActor,
	items: Items
) {
	const viewer = { id: actor.userId, householdId: actor.householdId };
	const stale: StaleItem[] = [];
	const planned = [];
	const replaced: SingleValue[] = [];
	const keys = new Set<string>();
	for (const [index, { command, expect, as }] of items.entries()) {
		if (!isInvertible(command)) throw refuse(index, phrase('errors.command.malformed'));
		const unadded = newNamedIn(command).some((id) => !keys.has(id));
		const adds = as === undefined ? null : addedBy(command.type);
		const misnamed = as !== undefined && (adds === null || keys.has(as) || !adds(as));
		if (unadded || misnamed) throw refuse(index, phrase('errors.command.malformed'));
		if (as !== undefined) keys.add(as);
		planned.push({ command, as });
		// Somebody this set adds has no record yet, so there is nothing to compare with.
		if (command.type !== 'contact.add') {
			const people = aboutIn(command);
			const isNew = people.some(isNewPersonId);
			for (const contactId of people.filter((id) => !isNewPersonId(id)))
				if (!(await stores.contacts.findByIdVisibleTo(viewer, contactId)))
					throw refuse(index, phrase('errors.contact.notFound'));
			const kind = await namedFieldKind(stores, viewer, command);
			const values = singleValuesOf(command, kind);
			if (values.some((value) => replaced.some((earlier) => isSameValue(value, earlier))))
				throw refuse(index, phrase('errors.changeSet.sameValue'));
			replaced.push(...values);
			if (isNew) continue;
		}
		const read = await currentValue(reads, viewer, command);
		if (!read) throw refuse(index, phrase('errors.command.malformed'));
		if (read.current !== expect) stale.push({ index, current: read.current });
	}
	if (stale.length > 0) throw new NothingWritten({ status: 'stale', items: stale });
	return planned;
}

/** The moment as the set's new people are called now; its refusal names the place after the items. */
async function writeMoment(
	deps: ChangeSetDeps,
	actor: CommandActor,
	moment: SetMoment,
	ids: ReadonlyMap<string, string>,
	index: number
): Promise<KeptMoment> {
	const named = (one: string) => ids.get(one) ?? one;
	const payload = {
		...moment,
		...(moment.anchorId !== undefined && { anchorId: named(moment.anchorId) }),
		...(moment.subjectIds && { subjectIds: moment.subjectIds.map(named) })
	};
	const unadded = [payload.anchorId, ...(payload.subjectIds ?? [])].some(
		(one) => one !== undefined && isNewPersonId(one)
	);
	if (unadded) throw refuse(index, phrase('errors.command.malformed'));
	try {
		const captured = await deps.handlers['moment.capture'](actor, payload);
		if (captured.writtenDigest === undefined) throw new Error('A moment without its digest');
		return {
			entryId: captured.entryId,
			digest: captured.writtenDigest,
			contactId: captured.anchorContactId
		};
	} catch (err) {
		if (err instanceof TranslatableError) throw refuse(index, err.phrase);
		throw new CommandFailedError({ id: 'moment', type: 'moment.capture' }, err);
	}
}

/** Applies every item for `actor`, and the moment after them, or none: a value changed meanwhile and a refused item are answers, an item failing otherwise is thrown as a `CommandFailedError`, and a failing read or claim as it is; a repeated id gets the first result, whatever its 1 to 30 items are. A set holds at least one item or its moment. */
export async function applyChangeSet(
	deps: ChangeSetDeps,
	actor: CommandActor,
	{ id, items, moment }: { id: string; items: Items; moment?: SetMoment | undefined }
): Promise<ChangeSetOutcome> {
	const { changeSets, uow, clock } = deps;
	const applied: ChangeSetOutcome = { status: 'applied', changeSetId: id };
	if ((items.length === 0 && !moment) || items.length > MAX_CHANGE_SET_ITEMS) {
		const index = Math.min(items.length, MAX_CHANGE_SET_ITEMS);
		return refuse(index, phrase('errors.command.malformed')).outcome;
	}
	try {
		const outcome = await uow.run(async (): Promise<ChangeSetOutcome> => {
			const claimed = await changeSets.insert({
				id,
				householdId: actor.householdId,
				memberId: actor.userId,
				createdAt: clock.now(),
				inverse: [],
				undoneAt: null
			});
			if (!claimed) {
				const first = await changeSets.find(actor.householdId, id);
				if (first?.memberId === actor.userId)
					return { ...applied, ...addedIds(readInverses(first.inverse)) };
				throw refuse(0, phrase('errors.command.idTaken'));
			}
			const inverses = [];
			const ids = new Map<string, string>();
			const planned = await requireAsExpected(deps, actor, items);
			for (const [index, { command, as }] of planned.entries()) {
				const named = withPeople(command, (one) => ids.get(one) ?? one);
				if (!isInvertible(named)) throw refuse(index, phrase('errors.command.malformed'));
				try {
					const inverse = await writeWithInverse(deps, actor, named);
					if (as) ids.set(as, inverse.recordId);
					inverses.push({ ...inverse, ...(as && { as }) });
				} catch (err) {
					if (err instanceof TranslatableError) throw refuse(index, err.phrase);
					throw new CommandFailedError(named, err);
				}
			}
			const kept = moment ? await writeMoment(deps, actor, moment, ids, items.length) : null;
			await deps.inverses.keepInverse(actor.householdId, id, inverses, kept);
			return { ...applied, ...addedIds(inverses) };
		});
		await pruneChangeSets(deps);
		return outcome;
	} catch (err) {
		if (err instanceof NothingWritten) return err.outcome;
		throw err;
	}
}

/** Takes back a set `actor` applied, last item first and all at once; what was changed since is left alone and named in `kept`, in the set's order. Anybody else's, an unknown, an undone and a day-old set are refused alike, and a death that may not be taken back refuses the whole set; a failing removal is thrown and takes nothing back, a file that cannot be deleted is logged and the undo stands. */
export async function undoChangeSet(
	deps: ChangeSetDeps,
	actor: CommandActor,
	{ id }: { id: string }
): Promise<UndoOutcome> {
	const { changeSets, uow, clock } = deps;
	const files: string[] = [];
	// A file goes only once the undo is committed: a rolled-back one brings its row back.
	const later = { ...deps, media: { delete: async (file: string) => void files.push(file) } };
	const takeAll = async (): Promise<UndoOutcome> => {
		const now = clock.now();
		const set = await changeSets.find(actor.householdId, id);
		const mine = set?.memberId === actor.userId && set.undoneAt === null;
		if (!mine || now - set.createdAt > CHANGE_SET_RETENTION_MS) {
			return { status: 'refused', reason: phrase('errors.changeSet.tooLate') };
		}
		const kept: KeptItem[] = [];
		const inverses = readInverses(set.inverse);
		// Written last, so taken back first.
		const moment = await deps.inverses.momentOf(actor.householdId, id);
		if (moment && (await deps.moments.removeUntouched(actor, moment, later.media)) === 'changed') {
			const { contactId } = moment;
			kept.push({ index: inverses.length, type: 'moment.capture', contactId, title: '' });
		}
		for (const [index, inverse] of [...inverses.entries()].toReversed()) {
			if (await takeBack(later, actor, inverse)) continue;
			const { type, contactId, title } = inverse;
			kept.unshift({ index, type, contactId, title });
		}
		await changeSets.markUndone(actor.householdId, id, now);
		return { status: 'undone', kept };
	};
	try {
		const outcome = await uow.run(takeAll);
		await deleteLeftFiles(deps, files);
		return outcome;
	} catch (err) {
		// Thrown so that the transaction rolls back: the set stays, to be undone once a tie is former.
		if (err instanceof TakeBackRefusedError) return { status: 'refused', reason: err.phrase };
		throw err;
	}
}
