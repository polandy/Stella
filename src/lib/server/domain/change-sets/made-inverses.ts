import type { Logger } from '../../log/logger';
import * as v from 'valibot';
import type { Command, CommandType } from '../../../commands/commands';
import type { CommandActor, CommandHandlers } from '../commands/dispatch';
import type { GiftRepository } from '../gifts/gifts';
import type { StockRepository } from '../gifts/stock';
import { removeStockItem } from '../gifts/stock';
import { takeBackRaise } from '../gifts/stock-raise';
import { givesSurpriseAway } from '../gifts/surprise-group';
import type { OwnPersonReads } from '../shared/idea-on-person';
import type { MediaStore } from '../media/avatars';
import type { IdGenerator } from '../../id';
import type { Clock } from '../../clock';
import { removeInteraction, type InteractionRepository } from '../interactions/interactions';
import { viewerOf } from './change-inverses';

// What takes back a log entry, a present for the stock (or its raise), a group of ideas and a piece handed out (docs/dev/02 §2.28.14), while each is as the set left it.

export const MADE_TYPES = [
	'interaction.log',
	'stock.add',
	'giftGroup.add',
	'stock.assign'
] as const satisfies readonly CommandType[];
export type MadeType = (typeof MADE_TYPES)[number];
type MadeCommand = Extract<Command, { type: MadeType }>;

export const isMadeCommand = (command: Command): command is MadeCommand =>
	MADE_TYPES.some((type) => type === command.type);

/** What the four are read and removed through. */
export interface MadeStores {
	gifts: Pick<
		GiftRepository,
		'findVisibleTo' | 'insert' | 'update' | 'remove' | 'listRecipientsOf'
	>;
	ownPeople: Pick<OwnPersonReads, 'memberWhoseOwnPerson'>;
	stock: StockRepository;
	interactions: InteractionRepository;
}

interface MadeDeps {
	stores: MadeStores;
	handlers: CommandHandlers;
	media: Pick<MediaStore, 'delete'>;
	log: Pick<Logger, 'error'>;
	clock: Clock;
	ids: IdGenerator;
}

const Gift = v.object({ contactId: v.string(), giftId: v.string(), written: v.string() });
export const MadeSchema = v.variant('of', [
	v.object({ of: v.literal('log'), written: v.string() }),
	v.object({ of: v.literal('stock'), written: v.string() }),
	v.object({ of: v.literal('stockRaise'), by: v.number() }),
	v.object({ of: v.literal('gifts'), gifts: v.array(Gift) })
]);
export type Made = v.InferOutput<typeof MadeSchema>;

interface Written {
	contactId: string;
	recordId: string;
	title: string;
	made: Made;
}

function gone(what: string): never {
	throw new Error(`The set wrote ${what}, which its author cannot read`);
}

/** The gift as it stands, without the givers' names, which are read from their own records. */
async function giftText({ gifts }: MadeStores, actor: CommandActor, contactId: string, id: string) {
	const gift = await gifts.findVisibleTo(viewerOf(actor), contactId, id);
	if (!gift) return null;
	const { giverName: _read, coGivers, ...own } = gift;
	const beside = coGivers.map((one) => ({ contactId: one.contactId, leftName: one.leftName }));
	return { title: gift.title, written: JSON.stringify({ ...own, coGivers: beside }) };
}

const logText = async (
	{ interactions }: MadeStores,
	actor: CommandActor,
	contactId: string,
	id: string
) => {
	const all = await interactions.listForContactVisibleTo(viewerOf(actor), contactId);
	const found = all.find((one) => one.id === id);
	return found ? { title: found.title ?? found.kind, written: JSON.stringify(found) } : null;
};

/** The item itself; what is taken from it is counted beside it. */
const stockText = async ({ stock }: MadeStores, actor: CommandActor, id: string) => {
	const found = await stock.findVisibleTo(viewerOf(actor), id);
	return found
		? {
				title: found.item.title,
				written: JSON.stringify(found.item),
				taken: found.assigned + found.given + found.hidden
			}
		: null;
};

/** Whether both say the same item: its change time alone moves when a raise since is taken back, and a set from before a column was added lacks what now reads null. */
const sameStock = (a: string, b: string): boolean => {
	const timeless = (written: string) =>
		JSON.stringify(JSON.parse(written), (key, value: unknown) =>
			key === 'updatedAt' ? undefined : (value ?? undefined)
		);
	return timeless(a) === timeless(b);
};

/** Each of the new gifts as it was written, with whom it is for. */
async function giftsMade(
	stores: MadeStores,
	actor: CommandActor,
	ids: readonly { contactId: string; giftId: string }[]
): Promise<Written> {
	const gifts = [];
	let title = '';
	for (const { contactId, giftId } of ids) {
		const found = await giftText(stores, actor, contactId, giftId);
		if (!found) gone(giftId);
		title = found.title;
		gifts.push({ contactId, giftId, written: found.written });
	}
	const [first] = gifts;
	if (!first) throw new Error('The set wrote no gift');
	return {
		contactId: first.contactId,
		recordId: first.giftId,
		title,
		made: { of: 'gifts', gifts }
	};
}

/** Applies the command and answers what takes it back. */
async function writeMade(
	{ stores, handlers }: MadeDeps,
	actor: CommandActor,
	command: MadeCommand
): Promise<Written> {
	switch (command.type) {
		case 'interaction.log': {
			const { contactId } = command.payload;
			const { interactionId } = await handlers['interaction.log'](actor, command.payload);
			const found = await logText(stores, actor, contactId, interactionId);
			if (!found) gone(interactionId);
			return {
				contactId,
				recordId: interactionId,
				title: found.title,
				made: { of: 'log', written: found.written }
			};
		}
		case 'stock.add': {
			const { stockItemId, raisedBy } = await handlers['stock.add'](actor, command.payload);
			const found = await stockText(stores, actor, stockItemId);
			if (!found) gone(stockItemId);
			return {
				contactId: '',
				recordId: stockItemId,
				title: found.title,
				made:
					raisedBy === null
						? { of: 'stock', written: found.written }
						: { of: 'stockRaise', by: raisedBy }
			};
		}
		case 'giftGroup.add': {
			const { giftIds, skipped } = await handlers['giftGroup.add'](actor, command.payload);
			const left = new Set(skipped.map((one) => one.contactId));
			const people = command.payload.recipients.filter((one) => !left.has(one.contactId));
			return giftsMade(
				stores,
				actor,
				giftIds.map((giftId, index) => ({ contactId: people[index]!.contactId, giftId }))
			);
		}
		case 'stock.assign': {
			const { contactIds } = command.payload;
			const { giftIds } = await handlers['stock.assign'](actor, command.payload);
			const people = [...new Set(contactIds)];
			return giftsMade(
				stores,
				actor,
				giftIds.map((giftId, index) => ({ contactId: people[index]!, giftId }))
			);
		}
	}
}

async function takingAllGivesAway(
	stores: MadeStores,
	actor: CommandActor,
	made: readonly { contactId: string; giftId: string }[]
): Promise<boolean> {
	const groups = new Map<string, Map<string, null>>();
	for (const { contactId, giftId } of made) {
		const gift = await stores.gifts.findVisibleTo(viewerOf(actor), contactId, giftId);
		if (!gift?.groupId) continue;
		const gone = groups.get(gift.groupId) ?? new Map<string, null>();
		groups.set(gift.groupId, gone.set(giftId, null));
	}
	const sight = { recipients: stores.gifts, ownPeople: stores.ownPeople };
	for (const [groupId, gone] of groups)
		if (await givesSurpriseAway(sight, actor.householdId, groupId, gone)) return true;
	return false;
}

/** Removes what the command made; false, with nothing removed, when any of it says something else since. */
export async function madeBack(
	{ stores, media, log, clock, ids }: MadeDeps,
	actor: CommandActor,
	contactId: string,
	recordId: string,
	made: Made
): Promise<boolean> {
	switch (made.of) {
		case 'log': {
			const found = await logText(stores, actor, contactId, recordId);
			if (found?.written !== made.written) return false;
			const remover = { ...viewerOf(actor), isAdmin: false };
			return removeInteraction(
				{ interactions: stores.interactions, clock, ids },
				remover,
				recordId
			);
		}
		case 'stock': {
			const found = await stockText(stores, actor, recordId);
			if (!found || found.taken > 0 || !sameStock(found.written, made.written)) return false;
			await removeStockItem({ ...stores, media, log }, actor, { stockItemId: recordId });
			return true;
		}
		case 'stockRaise':
			return takeBackRaise({ ...stores, clock }, actor, { stockItemId: recordId, by: made.by });
		case 'gifts': {
			for (const one of made.gifts) {
				const found = await giftText(stores, actor, one.contactId, one.giftId);
				if (found?.written !== one.written) return false;
			}
			// All at once: one by one, a surprise for a member would refuse the steps between (§2.25.11).
			if (await takingAllGivesAway(stores, actor, made.gifts)) return false;
			for (const one of made.gifts) await stores.gifts.remove(actor.householdId, one.giftId);
			return true;
		}
	}
}

/** The same as a change set keeps it: nothing of the person was replaced. */
export async function madeWithInverse(deps: MadeDeps, actor: CommandActor, command: MadeCommand) {
	const made = await writeMade(deps, actor, command);
	const none = { written: '', dates: [], fields: [], birth: null };
	return {
		type: command.type,
		...none,
		change: null,
		related: null,
		record: null,
		own: null,
		...made
	};
}
