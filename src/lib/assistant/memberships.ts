import { foldName } from '../immich/match';
import { slips } from './people';
import type { PersonChange, PersonField, Picks } from './person-change';
import type { MembershipKind } from './proposals';

// Circles and tags a text names, matched with those there are (docs/dev/02 §2.28.12): nothing here ever makes one.

/** A circle or a tag the words may mean, with the members or carriers the member sees. */
export interface Group {
	id: string;
	name: string;
	members: string[];
}

/** From so many letters on a word may hold a slip. */
const SLIP_FROM = 4;

const isNear = (said: string, word: string) =>
	said === word || (Math.min(said.length, word.length) >= SLIP_FROM && slips(said, word) <= 1);

/** Those `said` names: word for word, else with one slip a word. */
export function groupsNamed<G extends { name: string }>(groups: readonly G[], said: string): G[] {
	const words = foldName(said.replace(/^#/, ''));
	if (!words) return [];
	const exact = groups.filter(({ name }) => foldName(name) === words);
	if (exact.length > 0) return exact;
	const parts = words.split(' ');
	return groups.filter(({ name }) => {
		const own = foldName(name).split(' ');
		return own.length === parts.length && own.every((word, i) => isNear(parts[i] ?? '', word));
	});
}

const ACTIONS = {
	circleJoin: 'circle.join',
	circleLeave: 'circle.leave',
	tagAdd: 'tag.add',
	tagRemove: 'tag.remove'
} as const;

function commandFor(kind: MembershipKind, contactId: string, { id, name }: Group) {
	switch (kind) {
		case 'circleJoin':
			return {
				type: 'circle.join',
				payload: { contactId, circleName: name, role: null, circleId: id }
			} as const;
		case 'circleLeave':
			return { type: 'circle.leave', payload: { contactId, circleId: id } } as const;
		case 'tagAdd':
			return { type: 'tag.assign', payload: { contactId, name, color: null, tagId: id } } as const;
		case 'tagRemove':
			return { type: 'tag.remove', payload: { contactId, tagId: id } } as const;
	}
}

/** Joining one of `groups` or leaving it; several that fit are asked about. */
export function membershipChange(
	kind: MembershipKind,
	groups: readonly Group[],
	{ contactId, choice }: Picks
): PersonChange {
	const action = ACTIONS[kind];
	const leaves = kind === 'circleLeave' || kind === 'tagRemove';
	const name = kind === 'circleJoin' || kind === 'circleLeave' ? 'circle' : 'tag';
	const holds = ({ members }: Group) => members.includes(contactId);
	const open = contactId ? groups.filter((group) => holds(group) === leaves) : [...groups];
	const picked = open.find(({ id }) => id === choice(name));
	const group = open.length === 1 ? open[0] : picked;
	const edit = open.length > 1 ? open.map(({ id, name }) => ({ value: id, label: name })) : null;
	const field: PersonField = {
		name,
		before: leaves ? (group?.name ?? null) : null,
		after: edit ? (picked?.id ?? '') : leaves ? '' : (group?.name ?? groups[0]?.name ?? ''),
		edit
	};
	const blocked = group ? null : open.length > 0 ? 'choose' : leaves ? 'gone' : 'onRecord';
	return {
		action,
		fields: [field],
		expect: leaves ? (group?.name ?? null) : null,
		command: group && contactId ? commandFor(kind, contactId, group) : null,
		blocked,
		livesWith: []
	};
}

/** The groups once a save found the person in one already, or no longer in it. */
export function groupsNow(
	groups: readonly Group[],
	{ command }: PersonChange,
	current: string | null
): Group[] {
	if (!command) return [...groups];
	const { payload } = command;
	const id = 'circleId' in payload ? payload.circleId : 'tagId' in payload ? payload.tagId : null;
	if (!('contactId' in payload)) return [...groups];
	const { contactId } = payload;
	return groups.map((group) =>
		group.id !== id
			? group
			: {
					...group,
					members: [
						...group.members.filter((member) => member !== contactId),
						...(current === null ? [] : [contactId])
					]
				}
	);
}
