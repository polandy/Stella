import { startsAsSurprise } from '../../../assistant/gift-surprise';
import { giversOf } from '../../../assistant/givers';
import { hasGiftDay } from '../../../gifts/gifts';
import type { ProposedChange } from '../../../assistant/writes';
import type { When } from '../../../when/when';
import type { ProposalDeps } from './proposals';
import { field, Refused, type Built, type Context } from './proposal-records';
import { buildStock } from './proposal-stock';

// The slice 14 actions of a proposal (docs/dev/02 §2.28.14): a log entry, a group, the stock, and a record rewritten; an edit keeps whatever it does not name.

const nothing = (change: ProposedChange): never => {
	throw new Refused(change.key, 'no record the member sees has that id');
};

const changed = (name: string, next: string | undefined, before: string | null | undefined) =>
	next === undefined ? [] : field(name, next, before ?? null);

/** An idea's when is never a month, an outing's never a Christmas age. */
const giftWhen = (when: When | null) => (when && when.kind !== 'in_month' ? when : null);
function planWhen(when: When | null) {
	if (!when || when.kind === 'christmas_at_age' || when.kind === 'later') return null;
	if (when.kind === 'on_date' || when.kind === 'in_month') return when;
	const kind: 'from_age' | 'at_age' = when.kind === 'from_age' ? 'from_age' : 'at_age';
	return { kind, age: when.age };
}
const dayOf = (when: When | null) =>
	when?.kind === 'on_date' || when?.kind === 'in_month' ? when.on : null;

async function giftOf(
	deps: ProposalDeps,
	at: Context,
	change: ProposedChange,
	personId: string,
	id: string
) {
	const all = await deps.changeSets.reads.gifts.listForContactVisibleTo(at.viewer, personId);
	return all.find((one) => one.id === id) ?? nothing(change);
}

/** Who gives so far, by id: what an assignment replaces. */
function giversNow(gift: Awaited<ReturnType<typeof giftOf>>): string | null {
	const named = (id: string | null, shown: string | null, left: string | null) =>
		left ?? (shown === null ? 'someone' : (id ?? 'someone'));
	const first =
		gift.giverContactId || gift.giverLeftName
			? [named(gift.giverContactId, gift.giverName, gift.giverLeftName)]
			: [];
	const beside = gift.coGivers.map((one) => named(one.contactId, one.name, one.leftName));
	const all = [...(gift.giverIsHousehold ? ['household'] : []), ...first, ...beside];
	return all.join(' ') || null;
}

async function planOf(
	deps: ProposalDeps,
	at: Context,
	change: ProposedChange,
	personId: string,
	id: string
) {
	const all = await deps.changeSets.reads.plans.listForContactVisibleTo(at.viewer, personId);
	return all.find((one) => one.id === id) ?? nothing(change);
}

type Plan = Awaited<ReturnType<typeof planOf>>;

const planEdit = (
	plan: Plan,
	personId: string,
	edit: { title?: string; note?: string; url?: string; when?: When }
) => ({
	type: 'plan.edit' as const,
	payload: {
		contactId: personId,
		planId: plan.id,
		title: edit.title ?? plan.title,
		note: edit.note ?? plan.note,
		url: edit.url ?? plan.url,
		visibility: plan.visibility,
		hiddenFromPerson: plan.hiddenFromPerson,
		when: planWhen(edit.when ?? plan.when)
	}
});

/** Whether a group somebody gives starts kept from the members it is for (§2.25.12, D4); never one the asker is among, who cannot keep it from themselves. */
async function groupSurprise(
	deps: ProposalDeps,
	at: Context,
	ids: readonly string[],
	gift: { hasGiver: boolean; visibility: 'shared' | 'private' }
): Promise<boolean> {
	if (!ids.some((id) => at.keepFrom.includes(id))) return false;
	for (const id of ids) {
		const member = await deps.ownPeople.memberWhoseOwnPerson(at.viewer.householdId, id);
		if (member === at.viewer.id) return false;
	}
	return startsAsSurprise({ ...gift, givenOn: null, today: at.today });
}

/** What a slice 14 change does; null for any other. */
export async function buildAdded(
	deps: ProposalDeps,
	at: Context,
	change: ProposedChange,
	personId: string
): Promise<Built | null> {
	const { visibility } = change;
	switch (change.action) {
		case 'contact_log': {
			const day = change.day ?? at.today;
			return {
				shown: {
					fields: [
						...field('kind', change.kind),
						...field('title', change.text),
						...field('date', day)
					],
					effects: []
				},
				command: {
					type: 'interaction.log',
					payload: {
						contactId: personId,
						kind: change.kind,
						happenedAt: day,
						title: change.text ?? null,
						description: null,
						visibility,
						participantIds: []
					}
				}
			};
		}
		case 'gift_group': {
			const ids = [...new Set(change.personIds)];
			if (ids.length < 2) throw new Refused(change.key, 'a group is for two people or more');
			if (change.otherId && ids.includes(change.otherId))
				throw new Refused(change.key, 'a gift is not given by the one it is for');
			const { giver, coGivers } = giversOf(
				change.otherId ? { contactId: change.otherId } : null,
				[...new Set(change.coGiverIds ?? [])]
					.filter((id) => !ids.includes(id))
					.map((contactId) => ({ contactId }))
			);
			const from = [giver, ...coGivers].flatMap((one) =>
				one && 'contactId' in one ? [one.contactId] : []
			);
			const surprise = await groupSurprise(deps, at, ids, {
				hasGiver: giver !== null,
				visibility
			});
			return {
				shown: {
					fields: [
						...field('title', change.text),
						...field('with', ids.slice(1).join(' ')),
						...field('from', from.length > 0 ? from.join(' ') : undefined)
					],
					effects: surprise ? [{ type: 'surprise' }] : []
				},
				command: {
					type: 'giftGroup.add',
					payload: {
						title: change.text,
						note: null,
						url: null,
						occasion: null,
						visibility,
						when: null,
						recipients: ids.map((contactId) => ({ contactId })),
						...(surprise && { hiddenFromRecipients: true }),
						giver,
						coGivers
					}
				}
			};
		}
		case 'gift_assign': {
			const gift = await giftOf(deps, at, change, personId, change.recordId);
			if (change.otherId === personId)
				throw new Refused(change.key, 'a gift is not given by the one it is for');
			const others = [...new Set(change.coGiverIds ?? [])].filter(
				(id) => id !== personId && id !== change.otherId
			);
			return {
				shown: {
					fields: [
						...field('title', gift.title),
						...field('from', change.otherId, giversNow(gift)),
						...field('with', others.length > 0 ? others.join(' ') : undefined)
					],
					effects: []
				},
				command: {
					type: 'gift.assign',
					payload: {
						contactId: personId,
						giftId: gift.id,
						giver: { contactId: change.otherId },
						coGivers: others.map((contactId) => ({ contactId })),
						when: giftWhen(gift.when),
						hiddenFromRecipient: gift.hiddenFromRecipient
					}
				}
			};
		}
		case 'stock_add':
		case 'stock_give':
			return buildStock(deps, at, change, personId);
		case 'gift_change': {
			const gift = await giftOf(deps, at, change, personId, change.recordId);
			// An idea has no day, and its occasion is asked when it is given.
			if (!hasGiftDay(gift.state) && (change.occasion ?? change.day) !== undefined)
				throw new Refused(change.key, 'only a gift given has a day and an occasion');
			return {
				shown: {
					fields: [
						...field('title', change.text ?? gift.title),
						...changed('note', change.note, gift.note),
						...changed('value', change.value?.toString(), gift.value?.toString()),
						...changed('url', change.url, gift.url),
						...changed('occasion', change.occasion, gift.occasion),
						...changed('given', change.day, gift.givenOn)
					],
					effects: []
				},
				command: {
					type: 'gift.edit',
					payload: {
						contactId: personId,
						giftId: gift.id,
						title: change.text ?? gift.title,
						note: change.note ?? gift.note,
						url: change.url ?? gift.url,
						givenOn: change.day ?? gift.givenOn,
						occasion: change.occasion ?? gift.occasion,
						visibility: gift.visibility,
						hiddenFromRecipient: gift.hiddenFromRecipient,
						value: change.value ?? gift.value,
						when: giftWhen(gift.when)
					}
				}
			};
		}
		case 'todo_change': {
			const { todos } = deps.changeSets.reads;
			const todo =
				(await todos.findVisibleTo(at.viewer, personId, change.recordId)) ?? nothing(change);
			return {
				shown: {
					fields: [
						...field('task', change.text ?? todo.title),
						...changed('due', change.day, todo.dueOn)
					],
					effects: []
				},
				command: {
					type: 'todo.edit',
					payload: {
						contactId: personId,
						todoId: todo.id,
						title: change.text ?? todo.title,
						dueOn: change.day ?? todo.dueOn,
						visibility: todo.visibility
					}
				}
			};
		}
		case 'outing_change': {
			const plan = await planOf(deps, at, change, personId, change.recordId);
			const on = change.day ?? change.month;
			const when: When | undefined = change.day
				? { kind: 'on_date', on: change.day }
				: change.month
					? { kind: 'in_month', on: change.month }
					: undefined;
			return {
				shown: {
					fields: [
						...field('title', change.text ?? plan.title),
						...changed('date', on, dayOf(plan.when)),
						...changed('note', change.note, plan.note),
						...changed('url', change.url, plan.url)
					],
					effects: []
				},
				command: planEdit(plan, personId, {
					...(change.text !== undefined && { title: change.text }),
					...(change.note !== undefined && { note: change.note }),
					...(change.url !== undefined && { url: change.url }),
					...(when && { when })
				})
			};
		}
		case 'outing_book': {
			const plan = await planOf(deps, at, change, personId, change.recordId);
			const moved = change.day !== undefined && change.day !== dayOf(plan.when);
			const booked = plan.bookedAt !== null;
			if (booked && !moved) throw new Refused(change.key, 'the outing is booked already');
			const book = {
				type: 'plan.book' as const,
				payload: { contactId: personId, planId: plan.id }
			};
			const shown = {
				fields: [...field('title', plan.title), ...changed('date', change.day, dayOf(plan.when))],
				effects: []
			};
			if (!moved || change.day === undefined) return { shown, command: book };
			const edit = planEdit(plan, personId, { when: { kind: 'on_date', on: change.day } });
			return { shown, command: edit, ...(!booked && { then: book }) };
		}
		default:
			return null;
	}
}
