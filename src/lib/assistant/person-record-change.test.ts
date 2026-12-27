import { describe, expect, it } from 'bun:test';
import { createTranslator } from '../i18n/translate';
import { NO_RECORDS, countsValue, type PersonStanding } from '../commands/record-counts';
import type { Picks } from './person-change';
import { NOBODY } from './person-facts';
import {
	personRecordChange,
	revealOf,
	survivorOf,
	type MemberRights,
	type PersonRecordReads
} from './person-record-change';
import type { PersonRecordKind } from './proposals';

const t = createTranslator('en');
const standing = (over: Partial<PersonStanding> = {}): PersonStanding => ({
	visibility: 'shared',
	createdAt: 5,
	counts: NO_RECORDS,
	...over
});
const counted = (notes: number) => ({ ...NO_RECORDS, note: notes });
const admin: MemberRights = { isAdmin: true, selfId: 'me' };

function changeOf(
	kind: PersonRecordKind,
	{
		standings = {},
		member = admin,
		archived = false,
		contactId = 'lea',
		otherId = 'ben',
		choices = {}
	}: Partial<Omit<PersonRecordReads, 'records'>> & {
		archived?: boolean;
		contactId?: string;
		otherId?: string;
		choices?: Record<string, string>;
	} = {}
) {
	const picks: Picks = {
		contactId,
		text: () => undefined,
		choice: (name) => choices[name],
		day: undefined
	};
	const records = {
		lea: { ...NOBODY, displayName: 'Lea', archived },
		ben: { ...NOBODY, displayName: 'Ben' }
	};
	return personRecordChange(kind, otherId, { records, standings, member }, picks);
}

describe('survivorOf', () => {
	it('keeps the one with more records, whichever is named first', () => {
		const standings = {
			lea: standing({ counts: counted(1), createdAt: 1 }),
			ben: standing({ counts: counted(3), createdAt: 9 })
		};
		expect(survivorOf('lea', 'ben', standings)).toBe('ben');
		expect(survivorOf('ben', 'lea', standings)).toBe('ben');
	});

	it('keeps the older one when they hold as many', () => {
		const standings = { lea: standing({ createdAt: 9 }), ben: standing({ createdAt: 2 }) };
		expect(survivorOf('lea', 'ben', standings)).toBe('ben');
		expect(survivorOf('ben', 'lea', standings)).toBe('ben');
	});

	it('keeps the first named when nothing tells them apart', () => {
		expect(survivorOf('lea', 'ben', {})).toBe('lea');
	});
});

describe('an archive', () => {
	it('is sent for whoever is not archived yet, by a plain member too', () => {
		const change = changeOf('personArchive', { member: { isAdmin: false, selfId: null } });
		expect(change.command).toEqual({ type: 'contact.archive', payload: { contactId: 'lea' } });
		expect([change.expect, change.blocked]).toEqual([null, null]);
	});

	it('is on record for somebody archived', () => {
		const change = changeOf('personArchive', { archived: true });
		expect([change.command, change.blocked]).toEqual([null, 'onRecord']);
	});
});

describe('a delete', () => {
	const standings = { lea: standing({ counts: counted(2) }) };

	it('says what is lost and sends the very counts it showed', () => {
		const change = changeOf('personDelete', { standings });
		expect(change.fields).toEqual([
			{ name: 'lost', before: null, after: countsValue(counted(2)), edit: null }
		]);
		expect(change.command).toEqual({
			type: 'contact.remove',
			payload: { contactId: 'lea', counts: counted(2) }
		});
	});

	it('is an admin’s, and never of the member’s own person', () => {
		const member = { isAdmin: false, selfId: null };
		expect(changeOf('personDelete', { standings, member })).toMatchObject({
			command: null,
			blocked: 'notAdmin'
		});
		expect(
			changeOf('personDelete', { standings, member: { isAdmin: true, selfId: 'lea' } })
		).toMatchObject({ command: null, blocked: 'ownPerson' });
	});
});

describe('a merge', () => {
	const standings = {
		lea: standing({ counts: counted(3) }),
		ben: standing({ counts: counted(1) })
	};

	it('says who stays, who goes and what comes across', () => {
		const change = changeOf('personMerge', { standings });
		expect(change.fields.map(({ name, after }) => [name, after])).toEqual([
			['stays', 'Lea'],
			['goes', 'Ben'],
			['joined', countsValue(counted(1))]
		]);
		expect(change.command).toEqual({
			type: 'contact.merge',
			payload: { contactId: 'lea', mergedId: 'ben', confirmReveal: false, counts: counted(1) }
		});
	});

	it('turns round when the member swaps the two, with the other one’s counts', () => {
		expect(
			changeOf('personMerge', { standings, choices: { stays: 'ben' } }).command?.payload
		).toMatchObject({ contactId: 'ben', mergedId: 'lea', counts: counted(3) });
	});

	it('goes by the records again when who was to stay is no longer among the two', () => {
		expect(
			changeOf('personMerge', { standings, choices: { stays: 'mia' } }).command?.payload
		).toMatchObject({ contactId: 'lea', mergedId: 'ben' });
	});

	it('waits for the other person, and is none with oneself', () => {
		for (const otherId of ['', 'lea'])
			expect(changeOf('personMerge', { standings, otherId })).toMatchObject({
				command: null,
				fields: [],
				blocked: 'other'
			});
	});

	it('asks before a private person’s records go to a shared one, for this very pair', () => {
		const mixed = { ...standings, ben: standing({ visibility: 'private' }) };
		const asked = changeOf('personMerge', { standings: mixed });
		expect([asked.command, asked.blocked, asked.merge?.reveals]).toEqual([
			null,
			'revealsPrivate',
			true
		]);
		expect(asked.merge?.refusal?.(t)).toBe(
			t('errors.merge.revealsPrivate', { keep: 'Lea', mergedAway: 'Ben' })
		);
		const confirmed = changeOf('personMerge', {
			standings: mixed,
			choices: { reveal: revealOf('lea', 'ben') }
		});
		expect(confirmed.command?.payload).toMatchObject({ confirmReveal: true });
		expect(confirmed.blocked).toBeNull();
		expect(
			changeOf('personMerge', { standings: mixed, choices: { reveal: revealOf('lea', 'mia') } })
				.blocked
		).toBe('revealsPrivate');
	});

	it('is blocked where shared records would be hidden', () => {
		const mixed = { ...standings, lea: standing({ visibility: 'private', counts: counted(3) }) };
		const change = changeOf('personMerge', { standings: mixed });
		expect([change.command, change.blocked]).toEqual([null, 'wouldHide']);
		expect(change.merge?.refusal?.(t)).toBe(
			t('errors.merge.wouldHide', { keep: 'Lea', mergedAway: 'Ben' })
		);
	});

	it('is an admin’s, and ends anyone but the member’s own person', () => {
		expect(
			changeOf('personMerge', { standings, member: { isAdmin: false, selfId: null } })
		).toMatchObject({ command: null, fields: [], blocked: 'notAdmin' });
		const own = (selfId: string) =>
			changeOf('personMerge', { standings, member: { isAdmin: true, selfId } }).blocked;
		expect([own('ben'), own('lea')]).toEqual(['ownPerson', null]);
	});
});
