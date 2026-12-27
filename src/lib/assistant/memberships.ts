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
	/** The role each member holds, by person; those without one are left out. */
	roles?: Record<string, string | null>;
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
	circleCreate: 'circle.create',
	circleRename: 'circle.rename',
	circleRole: 'circle.setRole',
	tagAdd: 'tag.add',
	tagRemove: 'tag.remove'
} as const;

/** What a circle that does not exist yet is called by the rows that join it, `new-circle:<folded name>`. */
export const NEW_CIRCLE_PREFIX = 'new-circle:';
export const newCircleRef = (name: string) => `${NEW_CIRCLE_PREFIX}${foldName(name)}`;
export const isNewCircleRef = (id: string) => id.startsWith(NEW_CIRCLE_PREFIX);

type Plain = 'circleJoin' | 'circleLeave' | 'tagAdd' | 'tagRemove';

function commandFor(kind: Plain, contactId: string, { id, name }: Group) {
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

/** The words of a circle change: its name, and the new name or the role. */
export interface CircleWords {
	text: string;
	renamed: string;
}

const same = (a: string, b: string) => foldName(a) === foldName(b);

/** Making a circle: the name may be corrected in the row; a circle of that name stops it. */
function createChange(groups: readonly Group[], { text }: CircleWords, picks: Picks): PersonChange {
	const name = picks.text('circle') ?? text;
	const blocked = !name.trim()
		? 'empty'
		: groups.some((one) => same(one.name, name))
			? 'onRecord'
			: null;
	return {
		action: 'circle.create',
		fields: [{ name: 'circle', before: null, after: name, edit: 'text' }],
		expect: null,
		command: blocked ? null : { type: 'circle.create', payload: { name: name.trim() } },
		blocked,
		livesWith: []
	};
}

/** The one circle there is, or the member's choice among several that fit. */
function circleAmong(open: readonly Group[], picks: Picks) {
	const picked = open.find(({ id }) => id === picks.choice('which'));
	const group = open.length === 1 ? open[0] : picked;
	const edit = open.length > 1 ? open.map(({ id, name }) => ({ value: id, label: name })) : null;
	const which: PersonField[] = edit
		? [{ name: 'which', before: null, after: picked?.id ?? '', edit }]
		: [];
	const blocked = group ? null : open.length > 0 ? 'choose' : 'gone';
	return { group, which, blocked } as const;
}

function renameChange(
	groups: readonly Group[],
	{ renamed }: CircleWords,
	picks: Picks
): PersonChange {
	const { group, which, blocked: unsettled } = circleAmong(groups, picks);
	const name = picks.text('circle') ?? renamed;
	const blocked =
		unsettled ?? (!name.trim() ? 'empty' : same(group?.name ?? '', name) ? 'onRecord' : null);
	return {
		action: 'circle.rename',
		fields: [...which, { name: 'circle', before: group?.name ?? null, after: name, edit: 'text' }],
		expect: group?.name ?? null,
		command:
			blocked || !group
				? null
				: { type: 'circle.rename', payload: { circleId: group.id, name: name.trim() } },
		blocked,
		livesWith: []
	};
}

/** The role of somebody in a circle: only where they are a member. */
function roleChange(
	groups: readonly Group[],
	{ renamed }: CircleWords,
	picks: Picks
): PersonChange {
	const { contactId } = picks;
	const holding = contactId
		? groups.filter(({ members }) => members.includes(contactId))
		: [...groups];
	const { group, which, blocked: unsettled } = circleAmong(holding, picks);
	const before = (group?.roles?.[contactId] ?? '').trim();
	const role = picks.text('role') ?? renamed;
	const blocked =
		contactId && groups.length > 0 && holding.length === 0
			? 'notInCircle'
			: (unsettled ?? (same(role, before) ? 'onRecord' : null));
	return {
		action: 'circle.setRole',
		fields: [
			...which,
			{ name: 'circle', before: null, after: group?.name ?? groups[0]?.name ?? '', edit: null },
			{ name: 'role', before: before || null, after: role, edit: 'optionalText' }
		],
		expect: before || null,
		command:
			blocked || !group || !contactId
				? null
				: {
						type: 'circle.setRole',
						payload: { contactId, circleId: group.id, role: role.trim() || null }
					},
		blocked,
		livesWith: []
	};
}

/** Joining one of `groups` or leaving it, or a change to a circle; several that fit are asked about. */
export function membershipChange(
	kind: MembershipKind,
	groups: readonly Group[],
	picks: Picks,
	words: CircleWords = { text: '', renamed: '' }
): PersonChange {
	if (kind === 'circleCreate') return createChange(groups, words, picks);
	if (kind === 'circleRename') return renameChange(groups, words, picks);
	if (kind === 'circleRole') return roleChange(groups, words, picks);
	const { contactId, choice } = picks;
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

/** The groups once a save found the person in one already, or no longer in it, or a circle named or held otherwise. */
export function groupsNow(
	groups: readonly Group[],
	{ command }: PersonChange,
	current: string | null
): Group[] {
	if (!command) return [...groups];
	if (command.type === 'circle.rename') {
		const { circleId } = command.payload;
		return groups.map((one) => (one.id === circleId ? { ...one, name: current ?? one.name } : one));
	}
	if (command.type === 'circle.setRole') {
		const { circleId, contactId } = command.payload;
		return groups.map((one) =>
			one.id === circleId ? { ...one, roles: { ...one.roles, [contactId]: current } } : one
		);
	}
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
