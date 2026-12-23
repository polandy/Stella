import type { Viewer } from '../../access/visibility';
import { emptyChange, HomeGoneError, type HomeDeps, type HomeLine } from './homes';

/** What takes a rewritten line back (docs/dev/02 §2.28.5); names unseen members, so it never leaves the server. */
export interface HomeLineUndo {
	homeId: string;
	contactId: string;
	before: HomeLine & { updatedAt: number };
	after: HomeLine;
	/** Who moved out with an address of their own, and how they had lived there. */
	moved: {
		contactId: string;
		createdBy: string;
		createdAt: number;
		field: HomeLine & { id: string };
	}[];
}

const sameLine = (a: HomeLine, b: HomeLine) => a.label === b.label && a.value === b.value;

/** Reads what `changeHomeLine` is about to change; the answer, called after it, is what takes it back. */
export async function watchHomeLine(
	deps: Pick<HomeDeps, 'homes'>,
	viewer: Viewer,
	{ contactId, homeId }: { contactId: string; homeId: string }
): Promise<() => Promise<HomeLineUndo>> {
	const home = await deps.homes.findForMemberVisibleTo(viewer, homeId, contactId);
	if (!home) throw new HomeGoneError();
	const ids = home.members.map((member) => member.contactId);
	const had = new Set((await deps.homes.addressesOf(ids)).map(({ id }) => id));
	return async () => {
		const after = await deps.homes.lineOf(viewer.householdId, homeId);
		if (!after) throw new HomeGoneError();
		const has = await deps.homes.addressesOf(ids);
		const moved = home.members.flatMap(({ contactId: member, createdBy, createdAt }) => {
			const theirs = has.filter((address) => address.contactId === member);
			if (theirs.some((address) => address.id === homeId)) return [];
			const own = theirs.find((address) => address.source === 'field' && !had.has(address.id));
			if (!own) return [];
			const field = { id: own.id, label: own.label, value: own.value };
			return [{ contactId: member, createdBy, createdAt, field }];
		});
		const { label, value, updatedAt } = home;
		return { homeId, contactId, before: { label, value, updatedAt }, after, moved };
	};
}

/** Puts a rewritten line back and moves in again whoever it moved out and whose address is untouched; false, with nothing written, when the home is gone or it or the person's address says something else since. */
export async function undoHomeLine(
	deps: Pick<HomeDeps, 'homes' | 'contacts'>,
	viewer: Viewer,
	{ homeId, contactId, before, after, moved }: HomeLineUndo
): Promise<boolean> {
	if (!(await deps.contacts.findByIdVisibleTo(viewer, contactId))) return false;
	const line = await deps.homes.lineOf(viewer.householdId, homeId);
	if (!line || !sameLine(line, after)) return false;
	const has = await deps.homes.addressesOf(moved.map((one) => one.contactId));
	const back = moved.filter(({ field }) =>
		has.some((address) => address.id === field.id && sameLine(address, field))
	);
	const movedOut = moved.some((one) => one.contactId === contactId);
	const isThere = movedOut
		? back.some((one) => one.contactId === contactId)
		: (await deps.homes.findForMemberVisibleTo(viewer, homeId, contactId)) !== null;
	if (!isThere) return false;
	await deps.homes.apply({
		...emptyChange(),
		update: movedOut ? null : { id: homeId, ...before },
		dropFields: back.map((one) => ({ contactId: one.contactId, fieldId: one.field.id })),
		join: back.map(({ field: _field, ...membership }) => ({ homeId, ...membership }))
	});
	return true;
}
