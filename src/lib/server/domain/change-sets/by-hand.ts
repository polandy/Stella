import * as v from 'valibot';
import type { CommandPayloads } from '../../../commands/commands';
import type { Viewer } from '../../access/visibility';
import type {
	CommandActor,
	CommandHandlers,
	CommandReceiptRepository,
	CommandResults
} from '../commands/dispatch';
import { afterCommit } from '../commands/partially-applied';
import { entryDigest } from '../journal/written';
import { viewerOf } from './change-inverses';
import { pruneChangeSets, type ChangeSetDeps, type KeptMoment } from './change-sets';
import { inverseOfAdded, inverseOfAddedPerson, readInverses, type Inverse } from './inverses';
import { alike, entryOf, type MomentChange } from './moment-inverses';

// A moment saved or edited, and an idea, to-do or outing added, kept as a set of one so that a toast can take it back (docs/dev/02 §2.23).

type Captured = CommandResults['moment.capture'];
type State = Pick<MomentChange, 'before' | 'planIds'> & {
	pictures: NonNullable<MomentChange['pictures']>['before'];
};

/** The set's id, or null for a write with no way back, whose toast then offers no *Undo*. */
type SetId = string | null;

async function stateOf(
	{ stores }: Pick<ChangeSetDeps, 'stores'>,
	viewer: Viewer,
	contactId: string,
	id: string
): Promise<State | null> {
	const before = await entryOf(stores, viewer, contactId, id);
	if (!before) return null;
	const planIds = await stores.own.momentPlanIds(id);
	return { before, planIds, pictures: await stores.own.picturesOf(id) };
}

async function keepSet(
	deps: ChangeSetDeps,
	actor: CommandActor,
	inverses: Inverse[],
	moment: KeptMoment | null
): Promise<string> {
	const { changeSets, uow, clock, stores } = deps;
	const id = stores.ids.next();
	const { householdId, userId: memberId } = actor;
	await uow.run(async () => {
		const createdAt = clock.now();
		await changeSets.insert({
			id,
			householdId,
			memberId,
			createdAt,
			inverse: inverses,
			undoneAt: null
		});
		await deps.inverses.keepInverse(householdId, id, inverses, moment);
	});
	await pruneChangeSets(deps);
	return id;
}

const changeOf = (was: State, now: State): Inverse => ({
	type: 'journal.edit',
	contactId: now.before.contactId,
	recordId: now.before.id,
	title: now.before.body,
	written: '',
	dates: [],
	fields: [],
	birth: null,
	change: null,
	related: null,
	record: null,
	made: null,
	own: {
		of: 'moment',
		before: was.before,
		after: now.before,
		planIds: was.planIds,
		pictures: { before: was.pictures, after: now.pictures }
	}
});

/** Whether `now` is `was` with only this save's text added, so that going back drops nothing else. */
function onlyJoined(was: State, now: State, writtenDigest: string, subjectIds: readonly string[]) {
	const start = `${was.before.body}\n\n`;
	const added = now.before.body.slice(start.length);
	return (
		now.before.body.startsWith(start) &&
		entryDigest(added, subjectIds) === writtenDigest &&
		alike(
			was.pictures.photos.map((one) => one.id),
			now.pictures.photos.map((one) => one.id)
		)
	);
}

async function recordCapture(
	deps: ChangeSetDeps,
	actor: CommandActor,
	that: readonly State[],
	captured: Captured
): Promise<Pick<Captured, 'changeSetId' | 'immichAssetIds'>> {
	const { entryId, writtenDigest: digest, anchorContactId, createdContactIds } = captured;
	if (digest === undefined) return {};
	const viewer = viewerOf(actor);
	const people = [];
	for (const id of createdContactIds)
		people.push(await inverseOfAddedPerson(deps.stores, viewer, id));
	const was = that.find(({ before }) => before.id === entryId);
	if (!was) {
		const { immich } = await deps.stores.own.picturesOf(entryId);
		const immichAssetIds = immich.map((one) => one.assetId);
		const moment = { entryId, digest, contactId: anchorContactId, photos: [], immichAssetIds };
		return { changeSetId: await keepSet(deps, actor, people, moment), immichAssetIds };
	}
	const now = await stateOf(deps, viewer, was.before.contactId, entryId);
	if (!now || !onlyJoined(was, now, digest, now.before.subjectIds)) return {};
	return { changeSetId: await keepSet(deps, actor, [...people, changeOf(was, now)], null) };
}

/** A photo that followed its moment belongs to the same save, so the same undo takes it. */
async function recordPhoto(
	deps: ChangeSetDeps,
	{ householdId }: CommandActor,
	parent: unknown,
	photoId: string
): Promise<void> {
	if (!v.is(v.object({ entryId: v.string(), changeSetId: v.string() }), parent)) return;
	const { entryId, changeSetId } = parent;
	await deps.uow.run(async () => {
		const set = await deps.changeSets.find(householdId, changeSetId);
		const { photos } = await deps.stores.own.picturesOf(entryId);
		const photo = photos.find((one) => one.id === photoId);
		if (!set || !photo) return;
		const { sizeBytes, width, height } = photo;
		const moment = await deps.inverses.momentOf(householdId, changeSetId);
		const inverses = readInverses(set.inverse);
		for (const { own } of inverses)
			if (own?.of === 'moment') own.pictures?.after.photos.push(photo);
		await deps.inverses.keepInverse(
			householdId,
			changeSetId,
			inverses,
			moment && { ...moment, photos: [...(moment.photos ?? []), { sizeBytes, width, height }] }
		);
	});
}

type AddedType = 'gift.add' | 'todo.add' | 'plan.add';

/** Keeps an added record as a set and answers `result` with its id. */
async function keptAdd<R extends object>(
	deps: ChangeSetDeps,
	actor: CommandActor,
	type: AddedType,
	ref: { contactId: string; id: string },
	result: R
): Promise<R & { changeSetId?: string }> {
	return afterCommit(async () => {
		const inverse = await inverseOfAdded(deps.stores, viewerOf(actor), type, ref);
		if (!inverse) return result;
		return { ...result, changeSetId: await keepSet(deps, actor, [inverse], null) };
	});
}

/** `handlers` as the dispatcher calls them: a save by hand is kept as a set, whose id its result carries. */
export function recordingHandlers(
	deps: ChangeSetDeps & { receipts: Pick<CommandReceiptRepository, 'find'> },
	handlers: CommandHandlers
): CommandHandlers {
	const sameDay = async (actor: CommandActor, payload: CommandPayloads['moment.capture']) => {
		const viewer = viewerOf(actor);
		const { entryDate, visibility } = payload;
		const states = [];
		for (const { id, contactId } of await deps.stores.own.ownMomentsOn(
			viewer,
			entryDate,
			visibility
		))
			states.push(await stateOf(deps, viewer, contactId, id));
		return states.filter((one) => one !== null);
	};
	return {
		...handlers,
		'moment.capture': async (actor, payload) => {
			const that = await sameDay(actor, payload);
			const captured = await handlers['moment.capture'](actor, payload);
			const kept = await afterCommit(() => recordCapture(deps, actor, that, captured));
			return { ...captured, ...kept };
		},
		'gift.add': async (actor, payload) => {
			const added = await handlers['gift.add'](actor, payload);
			// Only an idea's toast takes it back (§2.23).
			if (payload.state !== 'idea') return added;
			const ref = { contactId: payload.contactId, id: added.giftId };
			return keptAdd(deps, actor, 'gift.add', ref, added);
		},
		'todo.add': async (actor, payload) => {
			const added = await handlers['todo.add'](actor, payload);
			const ref = { contactId: payload.contactId, id: added.todoId };
			return keptAdd(deps, actor, 'todo.add', ref, added);
		},
		'plan.add': async (actor, payload) => {
			const added = await handlers['plan.add'](actor, payload);
			const ref = { contactId: payload.contactId, id: added.planId };
			return keptAdd(deps, actor, 'plan.add', ref, added);
		},
		'moment.photo': async (actor, payload) => {
			const photoId = await handlers['moment.photo'](actor, payload);
			await afterCommit(async () => {
				const parent = await deps.receipts.find(payload.parentId);
				await recordPhoto(deps, actor, parent?.result, photoId);
			});
			return photoId;
		}
	};
}

/** Which moment an edit is about, and the pictures its editor stored on it just before. */
export interface EditedMoment {
	contactId: string;
	entryId: string;
	addedPhotoIds: readonly string[];
	addedAssetIds: readonly string[];
}

/** Runs the edit `write` and keeps what it replaced; `write` answers the id holding the text, another one when the moment joined it, which nothing takes back. */
export async function recordEdit(
	deps: ChangeSetDeps,
	actor: CommandActor,
	{ contactId, entryId, addedPhotoIds, addedAssetIds }: EditedMoment,
	write: () => Promise<string | null>
): Promise<{ entryId: string | null; changeSetId: SetId }> {
	const viewer = viewerOf(actor);
	const found = await stateOf(deps, viewer, contactId, entryId);
	const kept = await write();
	if (!found || kept !== entryId) return { entryId: kept, changeSetId: null };
	const { photos, immich } = found.pictures;
	const was: State = {
		...found,
		pictures: {
			photos: photos.filter((one) => !addedPhotoIds.includes(one.id)),
			immich: immich.filter((one) => !addedAssetIds.includes(one.assetId))
		}
	};
	const { own } = deps.stores;
	const at = (await own.ownMomentsOn(viewer, was.before.entryDate, was.before.visibility)).find(
		({ id }) => id === entryId
	);
	const now = at ? await stateOf(deps, viewer, at.contactId, entryId) : null;
	if (!now) return { entryId, changeSetId: null };
	return { entryId, changeSetId: await keepSet(deps, actor, [changeOf(was, now)], null) };
}
