import * as v from 'valibot';
import { readChanges, type ChangeAction } from '../../../assistant/writes';
import { createTranslator } from '../../../i18n/translate';
import { readCommand } from '../../commands/parse';
import type { IdGenerator } from '../../id';
import type { CommandActor } from '../commands/dispatch';
import type { MomentReads } from '../journal/moment-reads';
import type { OwnPersonReads } from '../shared/idea-on-person';
import {
	applyChangeSet,
	undoChangeSet,
	type ChangeSetDeps,
	type ChangeSetItem,
	type SetMoment
} from './change-sets';
import { CHANGE_SET_RETENTION_MS } from './store';
import { PlannedSchema, weigh } from './proposal-weigh';
import { Refused } from './proposal-records';

// Propose, then confirm (docs/dev/02 §2.28.10): a client's changes are worked out against the record and kept for 10 minutes; only their confirmation writes, as one change set.

/** How long a proposal may be confirmed. */
export const PROPOSAL_LIFETIME_MS = 10 * 60 * 1000;

/** What an unknown, expired or another member's proposal is answered with, alike. */
export const PROPOSAL_EXPIRED = 'This proposal has expired; propose again.';
export const KEEP_EMPTY = 'keep names no change; nothing was written.';
export const CHANGED_MEANWHILE =
	'A value changed meanwhile, so nothing was written; show the new proposal to your user.';
const NOT_FITTING = 'The arguments do not fit the tool.';

/** One proposal as stored; `changes` and `items` are JSON the module wrote. */
export interface StoredProposal {
	id: string;
	householdId: string;
	memberId: string;
	createdAt: number;
	expiresAt: number;
	changes: unknown;
	items: unknown;
	result: unknown;
}

/** The port that keeps proposals. */
export interface ProposalRepository {
	insert(row: StoredProposal): Promise<void>;
	find(householdId: string, id: string): Promise<StoredProposal | null>;
	/** Stores the first confirmation's answer; false when one is stored already. */
	keepResult(householdId: string, id: string, result: object): Promise<boolean>;
	/** Deletes unconfirmed proposals expired by `now` and confirmed ones older than `keepConfirmedMs`; how many went. */
	prune(now: number, keepConfirmedMs: number): Promise<number>;
}

export interface ProposalDeps {
	proposals: ProposalRepository;
	/** What the confirmation applies and an undo takes back through; its reads weigh a proposal. */
	changeSets: ChangeSetDeps;
	/** Whom a gift somebody gives is kept from (§2.25.12). */
	ownPeople: OwnPersonReads;
	/** The moments a client may change or take off, and whether one holds photos. */
	moments: MomentReads;
	/** ULIDs, for the proposal and its commands. */
	ids: IdGenerator;
}

export type Risk = 'adds' | 'changes' | 'removes';

/** A value of a change as the user is to see it; `before` is null where nothing is there. */
export interface ShownField {
	name: string;
	before: string | null;
	after: string | null;
}

export type ShownEffect =
	/** Already so: confirming leaves it out. */
	| { type: 'onRecord' }
	/** People of that name are on record already. */
	| { type: 'sameName'; personIds: string[] }
	/** The code is in the stock already, so that item counts more and nothing else of it changes. */
	| { type: 'raises'; sentence: string }
	/** The change stands on the other person's page too. */
	| { type: 'bothPages'; otherId: string }
	/** Others the member sees live at the address that changes. */
	| { type: 'livesWith'; names: string[]; scope: 'only' | 'everyone' }
	/** Kept from the member it is for (§2.25.12). */
	| { type: 'surprise' }
	/** A death ends this partnership. */
	| { type: 'widows'; kind: 'marriage' | 'partnership'; name: string }
	/** The moment lands in the first one's story and names the others. */
	| { type: 'keptWith'; personIds: string[] };

/** One change as `propose_changes` answers it. */
export interface ShownChange {
	key: string;
	action: ChangeAction;
	/** Whom it is about; a person this proposal adds is `new:<newKey>`. */
	person: { id: string; name: string };
	fields: ShownField[];
	effects: ShownEffect[];
	risk: Risk;
	/** The record or the person is the member's own private one, or the change is made private. */
	private?: true;
}

export interface ProposalAnswer {
	proposalId: string;
	/** ISO time after which `confirm_changes` refuses it. */
	expiresAt: string;
	changes: ShownChange[];
}

export type ConfirmAnswer =
	| {
			changeSetId: string;
			done: { key: string; action: ChangeAction; personId: string }[];
			/** Keys left out as already on record. */
			unchanged: string[];
	  }
	| { message: string; stale: { key: string; current: string | null }[]; proposal: ProposalAnswer };

export type Answer<T> = T | { error: string };

/** Works out what `raw.changes` would do and keeps it for 10 minutes; writes nothing else. */
export async function proposeChanges(
	deps: ProposalDeps,
	actor: CommandActor,
	raw: unknown,
	today: string
): Promise<Answer<ProposalAnswer>> {
	const read = readChanges(
		typeof raw === 'object' && raw !== null ? Reflect.get(raw, 'changes') : null
	);
	if ('error' in read) return read;
	try {
		const { shown, planned } = await weigh(deps, actor, read.changes, today);
		const now = deps.changeSets.clock.now();
		const id = deps.ids.next();
		const expiresAt = now + PROPOSAL_LIFETIME_MS;
		await deps.proposals.prune(now, CHANGE_SET_RETENTION_MS);
		await deps.proposals.insert({
			id,
			householdId: actor.householdId,
			memberId: actor.userId,
			createdAt: now,
			expiresAt,
			changes: read.changes,
			items: planned,
			result: null
		});
		return { proposalId: id, expiresAt: new Date(expiresAt).toISOString(), changes: shown };
	} catch (err) {
		if (err instanceof Refused) return { error: err.message };
		throw err;
	}
}

const ConfirmArgs = v.object({ proposalId: v.string(), keep: v.array(v.string()) });
const UndoArgs = v.object({ changeSetId: v.pipe(v.string(), v.minLength(1)) });

/** Applies the kept keys of a proposal as one change set; a proposal confirmed before gets its first answer. */
export async function confirmChanges(
	deps: ProposalDeps,
	actor: CommandActor,
	raw: unknown,
	today: string
): Promise<Answer<ConfirmAnswer> | Record<string, unknown>> {
	const args = v.safeParse(ConfirmArgs, raw);
	if (!args.success) return { error: NOT_FITTING };
	const { proposalId, keep } = args.output;
	const stored = await deps.proposals.find(actor.householdId, proposalId);
	if (!stored || stored.memberId !== actor.userId) return { error: PROPOSAL_EXPIRED };
	if (stored.result !== null)
		return v.parse(
			v.custom<ConfirmAnswer>(() => true),
			stored.result
		);
	const { clock } = deps.changeSets;
	if (clock.now() > stored.expiresAt) return { error: PROPOSAL_EXPIRED };
	if (keep.length === 0) return { error: KEEP_EMPTY };
	const planned = v.parse(v.array(PlannedSchema), stored.items);
	const unknown = keep.find((key) => !planned.some((one) => one.key === key));
	if (unknown !== undefined)
		return { error: `keep names ${unknown}, which the proposal does not hold.` };
	const kept = planned.filter((one) => keep.includes(one.key));
	const adds = new Set(kept.flatMap((one) => (one.as ? [one.as] : [])));
	for (const one of kept) {
		const names = JSON.stringify([one.command, one.moment, one.personId]);
		const lacking = planned.find(
			(other) => other.as && !adds.has(other.as) && names.includes(`"${other.as}"`)
		);
		if (lacking)
			return {
				error: `Change ${one.key} names ${lacking.as}, whose change ${lacking.key} is not kept.`
			};
	}
	const applying = kept.filter((one) => !one.onRecord);
	const ordered = [
		...applying.filter((one) => one.as),
		...applying.filter((one) => !one.as && one.command)
	];
	const items: ChangeSetItem[] = [];
	const itemKeys: string[] = [];
	for (const one of ordered) {
		for (const command of [one.command, one.then]) {
			if (!command) continue;
			const read = readCommand({ ...command, id: deps.ids.next(), issuedAt: clock.now() });
			if (!read.ok) return { error: `Change ${one.key}: ${NOT_FITTING}` };
			items.push({ command: read.command, expect: one.expect, ...(one.as && { as: one.as }) });
			itemKeys.push(one.key);
		}
	}
	const momentOne = applying.find((one) => one.moment);
	const moment = momentOne?.moment
		? v.parse(
				v.custom<SetMoment>(() => true),
				momentOne.moment
			)
		: undefined;
	const unchanged = kept.filter((one) => one.onRecord).map((one) => one.key);
	if (items.length === 0 && !moment)
		return { error: `Every kept change is on record already; nothing was written.` };
	const outcome = await applyChangeSet(deps.changeSets, actor, { id: proposalId, items, moment });
	const keyAt = (index: number) => itemKeys[index] ?? momentOne?.key ?? '';
	switch (outcome.status) {
		case 'refused':
			return {
				error: `Change ${keyAt(outcome.index)}: ${outcome.reason(createTranslator(actor.locale))}`
			};
		case 'stale': {
			const again = await proposeChanges(deps, actor, { changes: stored.changes }, today);
			if ('error' in again) return again;
			const answer: ConfirmAnswer = {
				message: CHANGED_MEANWHILE,
				stale: outcome.items.map(({ index, current }) => ({ key: keyAt(index), current })),
				proposal: again
			};
			return (await deps.proposals.keepResult(actor.householdId, proposalId, answer))
				? answer
				: confirmChanges(deps, actor, raw, today);
		}
		case 'applied': {
			const ids = outcome.added ?? {};
			const answer: ConfirmAnswer = {
				changeSetId: outcome.changeSetId,
				done: [...ordered, ...(momentOne ? [momentOne] : [])].map((one) => ({
					key: one.key,
					action: v.parse(
						v.custom<ChangeAction>(() => true),
						one.action
					),
					personId: ids[one.personId] ?? one.personId
				})),
				unchanged
			};
			return (await deps.proposals.keepResult(actor.householdId, proposalId, answer))
				? answer
				: confirmChanges(deps, actor, raw, today);
		}
	}
}

/** Takes a change set back within 24 hours; what was changed since stays and is named. */
export async function undoChanges(
	deps: ProposalDeps,
	actor: CommandActor,
	raw: unknown
): Promise<Answer<{ undone: string; kept: { personId: string; type: string }[] }>> {
	const args = v.safeParse(UndoArgs, raw);
	if (!args.success) return { error: NOT_FITTING };
	const { changeSetId } = args.output;
	const outcome = await undoChangeSet(deps.changeSets, actor, { id: changeSetId });
	if (outcome.status === 'refused')
		return { error: outcome.reason(createTranslator(actor.locale)) };
	return {
		undone: changeSetId,
		kept: outcome.kept.map(({ contactId, type }) => ({ personId: contactId, type }))
	};
}
