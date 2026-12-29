import { valueFromForm } from '../gifts/value';
import { foldName } from '../immich/match';
import { STOCK_MAX_COUNT, wholeFromForm } from '../gifts/stock';
import { countIn } from '../gifts/stock-fit';
import { INTERACTION_KINDS } from '../story/interaction-kinds';
import { contactKindOf } from './contact-kinds';
import type { PersonChange, PersonCommand, PersonField, Picks } from './person-change';
import type { AddedKind, Proposal } from './proposals';
import { dayField, NOBODY_BESIDE, textField, type Alongside } from './record-shapes';

/** A log entry, a group of ideas or a present for the stock: nothing on record decides them. */
export function addedChange(
	kind: AddedKind,
	proposal: Proposal,
	personId: string,
	picks: Picks,
	beside: Alongside = NOBODY_BESIDE
): PersonChange {
	const none = { expect: null, command: null, blocked: null, livesWith: [] };
	const title = picks.text('title') ?? proposal.text;
	if (kind === 'contactLog') {
		const told =
			picks.choice('logKind') ?? contactKindOf(`${proposal.text} ${proposal.said ?? ''}`);
		const logKind = INTERACTION_KINDS.find((one) => one === told) ?? null;
		const day = (picks.day || proposal.day) ?? '';
		const fields: PersonField[] = [
			{
				name: 'logKind',
				before: null,
				after: logKind ?? '',
				edit: INTERACTION_KINDS.map((value) => ({ value, label: null }))
			},
			{ ...textField('title', null, title), edit: 'optionalText' },
			dayField('date', null, day)
		];
		const action = 'interaction.log';
		if (!logKind) return { ...none, action, fields, blocked: 'chooseKind' };
		const command: PersonCommand = {
			type: action,
			payload: {
				contactId: personId,
				kind: logKind,
				happenedAt: day,
				title: title.trim() || null,
				description: null,
				visibility: 'shared',
				participantIds: []
			}
		};
		return { ...none, action, fields, command };
	}
	if (kind === 'giftGroup') {
		const action = 'giftGroup.add';
		const fields = [textField('title', null, title)];
		if (!title.trim()) return { ...none, action, fields, blocked: 'empty' };
		const ids = [...new Set([personId, ...beside.otherIds])];
		if (ids.length < 2 && !beside.waiting)
			return { ...none, action, fields, blocked: 'groupOfOne' };
		const has = (id: string) =>
			proposal.found?.[id]?.some((one) => foldName(one.title) === foldName(title)) ?? false;
		if (!beside.waiting && ids.every(has)) return { ...none, action, fields, blocked: 'onRecord' };
		const recipients = ids.map((contactId) => ({ contactId }));
		const command: PersonCommand = {
			type: action,
			payload: {
				title: title.trim(),
				note: null,
				url: null,
				occasion: null,
				visibility: 'shared',
				when: null,
				recipients
			}
		};
		return { ...none, action, fields, command };
	}
	const action = 'stock.add';
	const said = countIn(proposal.text);
	const name = picks.text('title') ?? said.title;
	const count = picks.text('count') ?? String(said.count);
	const place = picks.text('place') ?? '';
	const value = picks.text('value') ?? '';
	const fields = [
		textField('title', null, name),
		textField('count', null, count),
		textField('place', null, place),
		textField('value', null, value)
	];
	const many = wholeFromForm(count);
	const worth = valueFromForm(value);
	const blocked = !name.trim()
		? 'empty'
		: typeof many !== 'number' || many < 1 || many > STOCK_MAX_COUNT
			? 'badCount'
			: worth === 'invalid'
				? 'badValue'
				: null;
	if (blocked) return { ...none, action, fields, blocked };
	const command: PersonCommand = {
		type: action,
		payload: {
			title: name.trim(),
			note: null,
			url: null,
			value: worth === 'invalid' ? null : worth,
			count: typeof many === 'number' ? many : 1,
			ageFrom: null,
			ageTo: null,
			boughtOn: proposal.day,
			boughtAt: null,
			storedAt: place.trim() || null,
			ean: null,
			description: null,
			visibility: 'shared'
		}
	};
	return { ...none, action, fields, command };
}
