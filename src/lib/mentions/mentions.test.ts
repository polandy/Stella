import { describe, expect, it } from 'bun:test';
import {
	extractHandles,
	createHandleResolver,
	extractMentionIds,
	mentionKey,
	resolveMentions,
	mentionsOtherThan,
	segmentMentions,
	type MentionCandidate
} from './mentions';

const CONTACTS: MentionCandidate[] = [
	{ id: 'anna', firstName: 'Anna', lastName: 'Weber', displayName: 'Anna Weber' },
	{ id: 'sandra', firstName: 'Sandra', lastName: 'Brunner', displayName: 'Sandra Brunner' },
	{ id: 'sabine-mueller', firstName: 'Sabine', lastName: 'Müller', displayName: 'Sabine Müller' },
	// An imported contact keeps its source id, which carries ':' separators (docs/dev/02 §2.16).
	{
		id: 'monica:contact:9',
		firstName: 'Janosch',
		lastName: 'Rohdewald',
		displayName: 'Janosch Rohdewald'
	}
];

describe('mentionKey', () => {
	it('normalises case, spaces and punctuation so typed handles match names', () => {
		expect(mentionKey('Anna Weber')).toBe('annaweber');
		expect(mentionKey('AnnaWeber')).toBe('annaweber');
		expect(mentionKey("Anne-Marie O'Neil")).toBe('annemarieoneil');
		expect(mentionKey('Sabine Müller')).toBe('sabinemuller');
		expect(mentionKey('Aurélien Quintard')).toBe(mentionKey('Aurelien Quintard'));
	});
});

describe('resolveMentions', () => {
	const resolve = createHandleResolver(CONTACTS);

	it('turns a unique typed handle into a canonical, id-based token', () => {
		const { body, ids } = resolveMentions('hiked with @SandraBrunner today', resolve);
		expect(body).toBe('hiked with @{contact:sandra} today');
		expect(ids).toEqual(['sandra']);
	});

	it('is case-insensitive and matches umlaut names', () => {
		expect(resolveMentions('@annaweber', resolve).body).toBe('@{contact:anna}');
		expect(resolveMentions('@SabineMüller', resolve).ids).toEqual(['sabine-mueller']);
	});

	it('resolves a handle typed without the accents its person’s name carries, and the other way round', () => {
		const r = createHandleResolver([
			{
				id: 'aurelien',
				firstName: 'Aurélien',
				lastName: 'Quintard',
				displayName: 'Aurélien Quintard'
			},
			{ id: 'odile', firstName: 'Odile', lastName: 'Lefevre', displayName: 'Odile Lefevre' }
		]);
		expect(resolveMentions('@AurelienQuintard', r).ids).toEqual(['aurelien']);
		expect(resolveMentions('@OdileLefèvre', r).ids).toEqual(['odile']);
	});

	it('matches @FirstnameLastname even when the display name is a hyphenated/married form', () => {
		const r = createHandleResolver([
			{
				id: 'sandra',
				firstName: 'Sandra',
				lastName: 'Brunner',
				displayName: 'Sandra Brunner-Keller'
			}
		]);
		// first+last handle resolves…
		expect(resolveMentions('@SandraBrunner', r).ids).toEqual(['sandra']);
		// …and so does the full display name
		expect(resolveMentions('@SandraBrunnerKeller', r).ids).toEqual(['sandra']);
	});

	it('passes existing canonical tokens through and still collects their id', () => {
		const { body, ids } = resolveMentions('saw @{contact:anna} at lunch', resolve);
		expect(body).toBe('saw @{contact:anna} at lunch');
		expect(ids).toEqual(['anna']);
	});

	it('dedupes ids across typed and canonical mentions, preserving order', () => {
		const { ids } = resolveMentions('@AnnaWeber and @{contact:anna} and @SandraBrunner', resolve);
		expect(ids).toEqual(['anna', 'sandra']);
	});

	it('leaves an unknown handle as literal text with no id', () => {
		const { body, ids } = resolveMentions('met @NobodyHere', resolve);
		expect(body).toBe('met @NobodyHere');
		expect(ids).toEqual([]);
	});

	it('leaves an ambiguous handle unresolved (two people, same first+last)', () => {
		const dupes = createHandleResolver([
			{ id: 'anna-1', firstName: 'Anna', lastName: 'Weber', displayName: 'Anna Weber' },
			{ id: 'anna-2', firstName: 'Anna', lastName: 'Weber', displayName: 'Anna Weber (cousin)' }
		]);
		const { body, ids } = resolveMentions('@AnnaWeber', dupes);
		expect(body).toBe('@AnnaWeber');
		expect(ids).toEqual([]);
	});

	it('names every person an ambiguous handle could be, so the author can be asked which', () => {
		const namesakes = createHandleResolver([
			{ id: 'thomas-hut', firstName: 'Thomas', lastName: null, displayName: 'Thomas' },
			{ id: 'thomas-lenk', firstName: 'Thomas', lastName: null, displayName: 'Thomas' },
			{ id: 'sandra', firstName: 'Sandra', lastName: 'Brunner', displayName: 'Sandra Brunner' }
		]);
		const resolved = resolveMentions(
			'@Thomas and @SandraBrunner, @thomas again, @Nobody',
			namesakes
		);
		expect(resolved.ids).toEqual(['sandra']);
		expect(resolved.ambiguous).toEqual([{ handle: 'Thomas', ids: ['thomas-hut', 'thomas-lenk'] }]);
	});

	it('takes two names that differ only in their accents for namesakes', () => {
		const namesakes = createHandleResolver([
			{ id: 'jurgen-1', firstName: 'Jürgen', lastName: 'Muller', displayName: 'Jürgen Muller' },
			{ id: 'jurgen-2', firstName: 'Jurgen', lastName: 'Müller', displayName: 'Jurgen Müller' }
		]);
		expect(resolveMentions('@JurgenMuller', namesakes).ambiguous).toEqual([
			{ handle: 'JurgenMuller', ids: ['jurgen-1', 'jurgen-2'] }
		]);
	});

	it('reports nothing ambiguous when every handle is somebody or nobody', () => {
		expect(resolveMentions('@AnnaWeber and @NobodyHere', resolve).ambiguous).toEqual([]);
	});

	it('does not treat an email address as a mention', () => {
		const { body, ids } = resolveMentions('mail anna@example.com about it', resolve);
		expect(body).toBe('mail anna@example.com about it');
		expect(ids).toEqual([]);
	});

	it('honours the \\@ escape and keeps it escaped (idempotent)', () => {
		const once = resolveMentions('rate \\@SandraBrunner stars', resolve);
		expect(once.body).toBe('rate \\@SandraBrunner stars');
		expect(once.ids).toEqual([]);
		// running again must not suddenly turn it into a mention
		expect(resolveMentions(once.body, resolve).ids).toEqual([]);
	});

	it('round-trips a mention of an imported contact, whose id contains colons', () => {
		const { body, ids } = resolveMentions('@JanoschRohdewald versucht anzurufen', resolve);
		expect(body).toBe('@{contact:monica:contact:9} versucht anzurufen');
		expect(ids).toEqual(['monica:contact:9']);
		// …and the token it wrote is recognised as canonical on the next save.
		expect(resolveMentions(body, resolve)).toEqual({ body, ids, ambiguous: [] });
	});

	it('is idempotent on an already-normalised body', () => {
		const first = resolveMentions('with @AnnaWeber', resolve).body;
		expect(resolveMentions(first, resolve).body).toBe(first);
	});
});

describe('extractHandles', () => {
	it('lists typed handles once each, in order, skipping tokens and escapes', () => {
		expect(
			extractHandles('with @Julia and @Marco, @Julia again, @{contact:c1}, \\@literal')
		).toEqual(['Julia', 'Marco']);
	});

	it('ignores e-mail-like text', () => {
		expect(extractHandles('mail anna@example.com')).toEqual([]);
	});
});

describe('extractMentionIds', () => {
	it('reads unique ids from canonical tokens only, in order', () => {
		expect(extractMentionIds('a @{contact:anna} b @{contact:sandra} c @{contact:anna}')).toEqual([
			'anna',
			'sandra'
		]);
	});

	it('reads a source id with colons as one id', () => {
		expect(extractMentionIds('@{contact:monica:contact:9} rief an')).toEqual(['monica:contact:9']);
	});

	it('ignores typed handles that were never resolved', () => {
		expect(extractMentionIds('just @AnnaWeber text')).toEqual([]);
	});
});

describe('segmentMentions', () => {
	it('splits a body into text and mention segments for chip rendering', () => {
		expect(segmentMentions('hi @{contact:anna}!')).toEqual([
			{ type: 'text', value: 'hi ' },
			{ type: 'mention', id: 'anna' },
			{ type: 'text', value: '!' }
		]);
	});

	it('segments a mention of an imported contact, whose id contains colons', () => {
		expect(segmentMentions('@{contact:monica:contact:9} rief an')).toEqual([
			{ type: 'mention', id: 'monica:contact:9' },
			{ type: 'text', value: ' rief an' }
		]);
	});

	it('returns a single text segment when there are no mentions', () => {
		expect(segmentMentions('nothing here')).toEqual([{ type: 'text', value: 'nothing here' }]);
	});
});

describe('mentionsOtherThan', () => {
	it('drops the person the text is about, who is its subject rather than a reference', () => {
		expect(mentionsOtherThan(['sandra', 'beat', 'lena'], ['beat'])).toEqual(['sandra', 'lena']);
	});

	it('keeps everyone when the subject is not among them', () => {
		expect(mentionsOtherThan(['sandra', 'lena'], ['beat'])).toEqual(['sandra', 'lena']);
	});

	it('drops every subject of a moment about several people (docs/dev/02 §2.20.3)', () => {
		expect(mentionsOtherThan(['sandra', 'beat', 'lena'], ['markus', 'sandra', 'lena'])).toEqual([
			'beat'
		]);
	});
});
