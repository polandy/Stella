import * as v from 'valibot';
import type { Command } from '../../../commands/commands';
import { phrase } from '../../../i18n/phrase';
import { TranslatableError } from '../../../i18n/translatable';
import type { Viewer } from '../../access/visibility';
import { CIRCLE_COLORS, CIRCLE_KINDS, type CircleDetails } from '../circles/circle-details';
import type { CircleRepository } from '../circles/circles';
import type { CommandActor, CommandHandlers } from '../commands/dispatch';
import { viewerOf } from './change-inverses';
import type { RelatedRowStore } from './link-inverses';

// What takes back the circle commands (docs/dev/02 §2.28.5): a new circle goes, a name or role is put back.

/** A circle as it is compared and put back: all it says, and when that was written. */
export type CircleRow = CircleDetails & { updatedAt: number };

export interface CircleRowStore {
	/** Null for a circle the viewer does not see. */
	circleRow(viewer: Viewer, circleId: string): Promise<CircleRow | null>;
	/** Deletes the viewer's own circle while nothing hangs on it, seen by them or not; false leaves it. */
	deleteUnusedCircle(viewer: Viewer, circleId: string): Promise<boolean>;
}

export interface CircleStores {
	circleWrites: Pick<CircleRepository, 'update' | 'setRoles'>;
	memberships: Pick<RelatedRowStore, 'membershipRow'>;
	own: CircleRowStore;
}

/** Thrown for a role given to somebody who is not in the circle, which would write nothing. */
export class NotInCircleError extends TranslatableError {
	constructor() {
		super(phrase('errors.circle.notMember'), 'NotInCircleError');
	}
}

const text = v.nullable(v.string());
const Circle = v.object({
	name: v.string(),
	description: text,
	kind: v.picklist(CIRCLE_KINDS),
	color: v.picklist(CIRCLE_COLORS),
	startDate: text,
	endDate: text,
	updatedAt: v.number()
});
const Role = v.object({ role: text, updatedAt: v.number() });

export const CircleChanges = [
	v.object({ of: v.literal('newCircle'), circleId: v.string(), after: Circle }),
	v.object({ of: v.literal('circle'), circleId: v.string(), before: Circle, after: Circle }),
	v.object({
		of: v.literal('role'),
		circleId: v.string(),
		before: Role,
		/** The whole membership as the set left it, as JSON text. */
		after: v.string()
	})
] as const;
type CircleChange = v.InferOutput<(typeof CircleChanges)[number]>;

export type CircleCommand = Extract<
	Command,
	{ type: 'circle.create' | 'circle.rename' | 'circle.setRole' }
>;

export const isCircleChange = (change: { of: string }): change is CircleChange =>
	change.of === 'newCircle' || change.of === 'circle' || change.of === 'role';

function gone(circleId: string): never {
	throw new Error(`A change of ${circleId} wrote what its author cannot read`);
}

async function circleOf(stores: CircleStores, viewer: Viewer, circleId: string) {
	const row = await stores.own.circleRow(viewer, circleId);
	return row && v.parse(Circle, row);
}

/** Applies the command and answers what it replaced; `contactId` is '' but for a role. */
export async function writeCircle(
	{ stores, handlers }: { stores: CircleStores; handlers: CommandHandlers },
	actor: CommandActor,
	command: CircleCommand
): Promise<{ contactId: string; recordId: string; title: string; change: CircleChange }> {
	const viewer = viewerOf(actor);
	switch (command.type) {
		case 'circle.create': {
			const { circleId } = await handlers['circle.create'](actor, command.payload);
			const after = (await circleOf(stores, viewer, circleId)) ?? gone(circleId);
			const change = { of: 'newCircle' as const, circleId, after };
			return { contactId: '', recordId: circleId, title: after.name, change };
		}
		case 'circle.rename': {
			const { circleId } = command.payload;
			const before = await circleOf(stores, viewer, circleId);
			await handlers['circle.rename'](actor, command.payload);
			const after = await circleOf(stores, viewer, circleId);
			if (!before || !after) gone(circleId);
			const change = { of: 'circle' as const, circleId, before, after };
			return { contactId: '', recordId: circleId, title: after.name, change };
		}
		case 'circle.setRole': {
			const { contactId, circleId } = command.payload;
			const before = await stores.memberships.membershipRow(viewer, circleId, contactId);
			if (!before) throw new NotInCircleError();
			await handlers['circle.setRole'](actor, command.payload);
			const after = await stores.memberships.membershipRow(viewer, circleId, contactId);
			const circle = await circleOf(stores, viewer, circleId);
			if (!after || !circle) gone(circleId);
			const change = {
				of: 'role' as const,
				circleId,
				before: v.parse(Role, before),
				after: JSON.stringify(after)
			};
			return { contactId, recordId: circleId, title: circle.name, change };
		}
	}
}

/** Puts it back; false, with nothing written, when it says something else since. */
export async function circleBack(
	stores: CircleStores,
	viewer: Viewer,
	contactId: string,
	change: CircleChange
): Promise<boolean> {
	switch (change.of) {
		case 'newCircle': {
			const now = await circleOf(stores, viewer, change.circleId);
			if (!alike(now, change.after)) return false;
			return stores.own.deleteUnusedCircle(viewer, change.circleId);
		}
		case 'circle': {
			const { circleId, before, after } = change;
			if (!alike(await circleOf(stores, viewer, circleId), after)) return false;
			const { updatedAt, ...details } = before;
			return stores.circleWrites.update(viewer, circleId, details, updatedAt);
		}
		case 'role': {
			const { circleId, before, after } = change;
			const now = await stores.memberships.membershipRow(viewer, circleId, contactId);
			if (!now || JSON.stringify(now) !== after) return false;
			const { role, updatedAt } = before;
			await stores.circleWrites.setRoles(circleId, [contactId], role, updatedAt);
			return true;
		}
	}
}

const alike = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
