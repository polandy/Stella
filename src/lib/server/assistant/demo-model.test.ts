import { describe, expect, it } from 'bun:test';
import { buildAskPrompt, type Finding } from '../../assistant/ask-prompt';
import { readingPrompt, readReading } from '../../assistant/reading';
import { buildStockPrompt, readStockAnswer, type PromptItem } from '../../assistant/stock-prompt';
import { readUniform, uniformPrompt } from '../../assistant/uniform';
import { AssistantTimedOutError } from '../domain/assistant/ports';
import { createDemoModel, DEMO_TOO_SLOW_CUE } from './demo-model';

/** What the demo reads out of a text, through the product's own prompt and reader; each change without its empty fields. */
const ask = async (text: string) => {
	const { signal } = new AbortController();
	const read = readReading(await createDemoModel().complete({ ...readingPrompt(text), signal }));
	expect(read?.unread).toBe(0);
	return {
		intent: read?.intent,
		changes: (read?.changes ?? []).map((change) =>
			Object.fromEntries(Object.entries(change).filter(([, value]) => value !== null))
		)
	};
};
const changesOf = async (text: string) => (await ask(text)).changes;

describe('createDemoModel', () => {
	it.each<[string, Record<string, string>]>([
		[
			'Calra Mustr hat Leo gestern ein Puzzle geschenkt',
			{ person: 'Leo', other: 'Calra Mustr', text: 'Puzzle', when: 'gestern' }
		],
		[
			'Anna hat Leo gestern einen Drachen geschenkt',
			{ person: 'Leo', other: 'Anna', text: 'Drachen', when: 'gestern' }
		],
		[
			'Wir haben Oskar gestern ein Teleskop geschenkt',
			{ person: 'Oskar', text: 'Teleskop', when: 'gestern' }
		],
		[
			'Calra Mustr gave Leo a puzzle yesterday',
			{ person: 'Leo', other: 'Calra Mustr', text: 'puzzle', when: 'yesterday' }
		],
		[
			'Clara Muster gave Leo the book The Neverending Story for Christmas',
			{ person: 'Leo', other: 'Clara Muster', text: 'The Neverending Story', when: 'for Christmas' }
		]
	])('reads the gift handed over in %s', async (text, gift) => {
		expect(await changesOf(text)).toEqual([{ action: 'gift_given', ...gift }]);
	});

	it.each<[string, Record<string, string>]>([
		['Ich habe 3 Lego-Sets auf Vorrat gekauft.', { action: 'stock_add', text: '3 Lego-Sets' }],
		['I bought two candles for the stock', { action: 'stock_add', text: 'two candles' }],
		['Gestern mit Anna telefoniert', { action: 'contact_log', person: 'Anna', when: 'Gestern' }],
		['Today I phoned Anna.', { action: 'contact_log', person: 'Anna', when: 'Today' }],
		[
			'Noah und Lea wünschen sich ein Zelt',
			{ action: 'gift_group', person: 'Noah und Lea', text: 'Zelt' }
		],
		[
			'Noah and Lea would like a tent',
			{ action: 'gift_group', person: 'Noah and Lea', text: 'tent' }
		],
		[
			'Rosa schenkt Oskar das Teleskop',
			{ action: 'gift_assign', person: 'Oskar', other: 'Rosa', text: 'Teleskop' }
		],
		[
			'Rosa is giving Oskar the telescope',
			{ action: 'gift_assign', person: 'Oskar', other: 'Rosa', text: 'telescope' }
		],
		[
			'Ich schenke Oskar das Teleskop',
			{ action: 'gift_assign', person: 'Oskar', other: 'Ich', text: 'Teleskop' }
		]
	])('reads the slice 14 change in %s', async (text, change) => {
		expect(await changesOf(text)).toEqual([change]);
	});

	it.each<[string, Record<string, string>]>([
		['Lea heisst jetzt Lea Meier.', { action: 'rename', person: 'Lea', text: 'Lea Meier' }],
		['Lea is now called Meier.', { action: 'rename', person: 'Lea', text: 'Meier' }],
		[
			'Greta hat eine neue Nummer: 044 555 12 34.',
			{ action: 'contact_set', person: 'Greta', text: '044 555 12 34' }
		],
		[
			'Greta has a new number 044 555 12 34',
			{ action: 'contact_set', person: 'Greta', text: '044 555 12 34' }
		],
		[
			'Jonas wohnt jetzt an der Rosenstrasse 4, 3000 Bern.',
			{ action: 'contact_set', person: 'Jonas', text: 'Rosenstrasse 4, 3000 Bern' }
		],
		[
			'Jonas now lives at Rosenstrasse 4, 3000 Bern.',
			{ action: 'contact_set', person: 'Jonas', text: 'Rosenstrasse 4, 3000 Bern' }
		],
		[
			'Jonas arbeitet jetzt bei der Post.',
			{ action: 'contact_set', person: 'Jonas', text: 'bei der Post' }
		],
		[
			'Jonas now works at the post office.',
			{ action: 'contact_set', person: 'Jonas', text: 'at the post office' }
		],
		[
			'Greta hat die Nummer 044 555 12 34 nicht mehr.',
			{ action: 'contact_remove', person: 'Greta', text: '044 555 12 34' }
		],
		[
			'Rosa ist am Freitag gestorben.',
			{ action: 'person_died', person: 'Rosa', when: 'am Freitag' }
		],
		['Rosa ist gestorben.', { action: 'person_died', person: 'Rosa' }],
		['Rosa died on Friday.', { action: 'person_died', person: 'Rosa', when: 'on Friday' }],
		[
			'Lea ist die Schwester von Ben.',
			{ action: 'relation_set', person: 'Lea', other: 'Ben', relation: 'sibling' }
		],
		[
			'Kaffee mit @Julia, sie ist die Schwester von @Marco',
			{ action: 'relation_set', person: '@Julia', other: '@Marco', relation: 'sibling' }
		],
		[
			'Lea hat sich gestern von Ben getrennt.',
			{ action: 'relation_ended', person: 'Lea', other: 'Ben', when: 'gestern' }
		],
		['Lea hat sich von Ben getrennt.', { action: 'relation_ended', person: 'Lea', other: 'Ben' }],
		[
			'Elias ist nicht der Onkel von Theo.',
			{ action: 'relation_remove', person: 'Elias', other: 'Theo', relation: 'aunt_uncle' }
		],
		['Lea ist nicht mehr im Kreis Chor.', { action: 'circle_leave', person: 'Lea', text: 'Chor' }],
		['Lea trägt den Tag velo nicht mehr.', { action: 'tag_remove', person: 'Lea', text: 'velo' }],
		['Lea ist jetzt im Kreis Chor.', { action: 'circle_join', person: 'Lea', text: 'Chor' }],
		['Lea is now in the circle Choir', { action: 'circle_join', person: 'Lea', text: 'Choir' }],
		['Lea bekommt den Tag velo.', { action: 'tag_add', person: 'Lea', text: 'velo' }],
		['Lea gets the tag bike', { action: 'tag_add', person: 'Lea', text: 'bike' }],
		['Lea ist dieselbe Person wie Ben.', { action: 'person_merge', person: 'Lea', other: 'Ben' }],
		['Lea is the same person as Ben', { action: 'person_merge', person: 'Lea', other: 'Ben' }],
		['Archiviere Lea.', { action: 'person_archive', person: 'Lea' }],
		['Archive Lea Muster', { action: 'person_archive', person: 'Lea Muster' }],
		['Lösch Felix Berger.', { action: 'person_delete', person: 'Felix Berger' }],
		['Felix Berger bitte ganz löschen', { action: 'person_delete', person: 'Felix Berger' }],
		['Please delete Felix Berger altogether.', { action: 'person_delete', person: 'Felix Berger' }],
		['Delete Felix Berger', { action: 'person_delete', person: 'Felix Berger' }],
		[
			'Lösch die Geschenkidee Teleskop bei Lea.',
			{ action: 'gift_remove', person: 'Lea', text: 'Teleskop' }
		],
		[
			'Lea hat mir einen Kaktus geschenkt.',
			{ action: 'gift_given', person: 'me', other: 'Lea', text: 'Kaktus' }
		],
		['Lea gave me a cactus.', { action: 'gift_given', person: 'me', other: 'Lea', text: 'cactus' }]
	])('reads the change to the person in %s', async (text, change) => {
		expect(await changesOf(text)).toEqual([change]);
	});

	it.each([
		['Elias ist nicht der Onkel, sondern der Götti von Theo.'],
		['Elias is not the uncle but the godfather of Theo']
	])('reads the link taken back and the one in its place in %s', async (text) => {
		const both = { person: 'Elias', other: 'Theo' };
		expect(await changesOf(text)).toEqual([
			{ action: 'relation_remove', ...both, relation: 'aunt_uncle' },
			{ action: 'relation_set', ...both, relation: 'godparent' }
		]);
	});

	it('reads a birthday told of a mistyped whole name', async () => {
		expect(await changesOf('Uqill Sortr hat am 17. Oktober Geburtstag')).toEqual([
			{ action: 'birthday_set', person: 'Uqill Sortr', when: 'am 17. Oktober' }
		]);
	});

	it('reads a gift whose receiver is named by a last name alone', async () => {
		expect(await changesOf('Anna hat Brunner gestern ein Puzzle geschenkt')).toEqual([
			{ action: 'gift_given', person: 'Brunner', other: 'Anna', text: 'Puzzle', when: 'gestern' }
		]);
	});

	it.each([
		[
			'Kaffee mit Sophie. Sie zieht im Februar nach Basel, wünscht sich ein Fondue-Set, und ich soll ihr bis Freitag das Rezept schicken',
			['Zieht im Februar nach Basel', 'ein Fondue-Set', 'Rezept schicken', 'bis Freitag']
		],
		[
			'Coffee with Sophie. She is moving to Basel in February, would like a fondue set, and I need to send her the recipe by Friday',
			['Is moving to Basel in February', 'a fondue set', 'Send the recipe', 'by Friday']
		]
	])(
		'reads each of several changes about the one named: %s',
		async (text, [fact, wish, task, when]) => {
			expect(await changesOf(text)).toEqual([
				{ action: 'note_add', person: 'Sophie', text: fact! },
				{ action: 'gift_wish', person: 'Sophie', text: wish! },
				{ action: 'todo_add', person: 'Sophie', text: task!, when: when! }
			]);
		}
	);

	it.each(['Mit Leo einen Schneemann gebaut', 'Built a snowman with Leo'])(
		'finds nothing to change in %s',
		async (text) => {
			expect(await ask(text)).toEqual({ intent: 'moment', changes: [] });
		}
	);

	it.each(['What about Noah?', 'Was wünscht sich Oskar?', 'Ist Lea schon 30?'])(
		'takes %s for a question, with no change in it',
		async (text) => {
			expect(await ask(text)).toEqual({ intent: 'question', changes: [] });
		}
	);

	it('takes a question with a date in it for a moment', async () => {
		expect((await ask('Kommt Lena am 14.6.?')).intent).toBe('moment');
	});

	it('takes a sentence with a question mark inside for a moment', async () => {
		expect((await ask('Kaffee mit Lena. Wer weiss, wie es weitergeht? Egal.')).intent).toBe(
			'moment'
		);
	});

	it('sorts each sentence by its cue, onto the first person it names', async () => {
		expect(
			await ask(
				'Tom wünscht sich ein Fondue-Set. Tom hat am 14.6. Geburtstag. Tom zieht nach Bern. Erinnern: Tom das Buch zurückgeben. Mit Tom im März in den Zoo. Tom heisst jetzt Meier.'
			)
		).toEqual({
			intent: 'change',
			changes: [
				{ action: 'gift_wish', person: 'Tom', text: 'ein Fondue-Set' },
				{ action: 'birthday_set', person: 'Tom', when: 'am 14.6.' },
				{ action: 'note_add', person: 'Tom', text: 'Tom zieht nach Bern' },
				{ action: 'todo_add', person: 'Tom', text: 'Tom das Buch zurückgeben' },
				{
					action: 'outing_add',
					person: 'Tom',
					text: 'Mit Tom im März in den Zoo',
					when: 'im März'
				},
				{ action: 'rename', person: 'Tom', text: 'Meier' }
			]
		});
	});

	it('reads English cues too', async () => {
		expect(await changesOf('Anna wishes for a scarf. Remind me: call Anna.')).toEqual([
			{ action: 'gift_wish', person: 'Anna', text: 'a scarf' },
			{ action: 'todo_add', person: 'Anna', text: 'call Anna' }
		]);
	});

	it.each<[string, Record<string, string>]>([
		[
			'Das Teleskop für Oskar ist gekauft',
			{ action: 'gift_bought', person: 'Oskar', text: 'Teleskop' }
		],
		[
			'The telescope for Oskar is bought',
			{ action: 'gift_bought', person: 'Oskar', text: 'telescope' }
		],
		['Das Rezept an Nina ist verschickt', { action: 'todo_done', person: 'Nina', text: 'Rezept' }],
		['The recipe to Nina is sent', { action: 'todo_done', person: 'Nina', text: 'recipe' }],
		[
			'Lösch die Geschenkidee Teleskop bei Oskar',
			{ action: 'gift_remove', person: 'Oskar', text: 'Teleskop' }
		],
		[
			'Delete the gift idea telescope of Oskar',
			{ action: 'gift_remove', person: 'Oskar', text: 'telescope' }
		],
		['Lösch das To-do Rezept bei Nina', { action: 'todo_remove', person: 'Nina', text: 'Rezept' }],
		['Lösch den Ausflug Zoo bei Nina', { action: 'outing_remove', person: 'Nina', text: 'Zoo' }],
		[
			'Lösch die Notiz Lakritze bei Nina',
			{ action: 'note_remove', person: 'Nina', text: 'Lakritze' }
		],
		[
			'Lösch den Jahrestag Hochzeitstag bei Nina',
			{ action: 'yearly_date_remove', person: 'Nina', text: 'Hochzeitstag' }
		],
		[
			'Im Moment von gestern mit Lea steht Kino, richtig ist Theater.',
			{ action: 'moment_change', person: 'Lea', text: 'Kino -> Theater', when: 'von gestern' }
		],
		[
			'In the moment with Lea from yesterday it says cinema, it should be theatre',
			{ action: 'moment_change', person: 'Lea', text: 'cinema -> theatre', when: 'from yesterday' }
		],
		[
			'Lösch den Moment von gestern mit Lea',
			{ action: 'moment_remove', person: 'Lea', when: 'von gestern' }
		],
		[
			'Delete the moment with Lea from yesterday',
			{ action: 'moment_remove', person: 'Lea', when: 'from yesterday' }
		],
		[
			'In der Notiz zu Lea steht Cello, richtig ist Geige',
			{ action: 'note_change', person: 'Lea', text: 'Cello -> Geige' }
		],
		[
			'In the note on Lea it says cello, it should be violin',
			{ action: 'note_change', person: 'Lea', text: 'cello -> violin' }
		],
		[
			'Beschreib Lea als Nachbarin mit Dackel',
			{ action: 'describe', person: 'Lea', text: 'Nachbarin mit Dackel' }
		],
		[
			'Describe Lea as the neighbour with the dog',
			{ action: 'describe', person: 'Lea', text: 'the neighbour with the dog' }
		],
		[
			'Das Geschlecht von Lea ist weiblich',
			{ action: 'gender_set', person: 'Lea', text: 'weiblich' }
		],
		['The gender of Lea is female', { action: 'gender_set', person: 'Lea', text: 'female' }],
		['Lege den Kreis Wandergruppe an', { action: 'circle_create', text: 'Wandergruppe' }],
		['Create the circle Hiking group', { action: 'circle_create', text: 'Hiking group' }],
		[
			'Der Kreis Chor heisst jetzt Kirchenchor',
			{ action: 'circle_rename', text: 'Chor -> Kirchenchor' }
		],
		[
			'The circle Choir is now called Church Choir',
			{ action: 'circle_rename', text: 'Choir -> Church Choir' }
		],
		[
			'Lea ist im Kreis Chor jetzt Leiterin',
			{ action: 'circle_role', person: 'Lea', text: 'Chor -> Leiterin' }
		],
		[
			'Lea is now conductor in the circle Choir',
			{ action: 'circle_role', person: 'Lea', text: 'Choir -> conductor' }
		]
	])('reads the change to a record in %s', async (text, change) => {
		expect(await ask(text)).toEqual({ intent: 'change', changes: [change] });
	});

	it('reads two removals of one text, each with the person it names', async () => {
		expect(
			await changesOf('Lösch die Geschenkidee Teleskop bei Oskar. Lösch das To-do Rezept bei Nina.')
		).toEqual([
			{ action: 'gift_remove', person: 'Oskar', text: 'Teleskop' },
			{ action: 'todo_remove', person: 'Nina', text: 'Rezept' }
		]);
	});

	it('is a moment without changes when the text holds nothing to keep', async () => {
		const nothing = { intent: 'moment' as const, changes: [] };
		expect(await ask('Tom war heute da.')).toEqual(nothing);
		expect(await ask('Wir waren spazieren.')).toEqual(nothing);
	});

	it('copies a handle as typed, so the member’s pick settles it', async () => {
		expect(await changesOf('Heute geschenkt an @TomMeier:\nTeapot (1)')).toEqual([
			{ action: 'gift_given', person: '@TomMeier', text: 'Teapot', when: 'Heute' }
		]);
	});

	it('reads a pasted order given today as one given gift per product, each once', async () => {
		const order = [
			'Folgende Bücher schenken wir heute Tom zu seinem Geburtstagsfest Zugestellt: 17. Dezember',
			'Die Sendung wurde im Briefkasten zugestellt.',
			' Anissa - Tome 1 La naissance d’une peste (1)',
			'Anissa - Tome 1 La naissance d’une peste (1)',
			'Widerruf, Rückgabe oder Ersatz: Berechtigt bis zum 15. Januar 2027',
			'Nochmals kaufen',
			' Mistinguette - tome 3 La reine du collège (3)',
			'Mistinguette - tome 3 La reine du collège (3)',
			'Nochmals kaufen'
		].join('\n');
		expect(await changesOf(order)).toEqual(
			['Anissa - Tome 1 La naissance d’une peste', 'Mistinguette - tome 3 La reine du collège'].map(
				(text) => ({ action: 'gift_given', person: 'Tom', text, when: 'heute' })
			)
		);
	});

	it('reads several gifts a person received in one sentence, the "von" kept in the title', async () => {
		expect(
			await changesOf(
				'Heute hat @TomBrunner ein YB-Tshirt und 50.- Metro Gutschein und eine YB Autogrammkarte von Spielername erhalten'
			)
		).toEqual(
			['YB-Tshirt', '50.- Metro Gutschein', 'YB Autogrammkarte von Spielername'].map((text) => ({
				action: 'gift_given',
				person: '@TomBrunner',
				text,
				when: 'Heute'
			}))
		);
	});

	it('puts a gift one person handed another on the one who got it, the giver beside', async () => {
		expect(await changesOf('Gestern hat @TomBrunner der @AnnaKeller ein Buch geschenkt')).toEqual([
			{
				action: 'gift_given',
				person: '@AnnaKeller',
				other: '@TomBrunner',
				text: 'Buch',
				when: 'Gestern'
			}
		]);
	});

	it('reads a gift for an occasion with both people as written, a mistyped giver too', async () => {
		expect(await changesOf('Alxe Brunr hat zu Weihnachten Tom das Buch Momo geschenkt')).toEqual([
			{
				action: 'gift_given',
				person: 'Tom',
				other: 'Alxe Brunr',
				text: 'Momo',
				when: 'zu Weihnachten'
			}
		]);
	});

	it('reads a birthday, the age and the school stage of one sentence, in German and English', async () => {
		expect(
			await changesOf(
				'@TomBrunner hat am 17. Oktober Geburtstag, ist jetzt 5 Jahre alt und im 1. Kindergartenjahr.'
			)
		).toEqual([
			{ action: 'birthday_set', person: '@TomBrunner', text: '5', when: 'am 17. Oktober' },
			{ action: 'school_set', person: '@TomBrunner', text: '1. Kindergartenjahr' }
		]);
		expect(
			await changesOf(
				'Tom has his birthday on 17 October, is 5 years old now and in his first kindergarten year.'
			)
		).toEqual([
			{ action: 'birthday_set', person: 'Tom', text: '5', when: 'on 17 October' },
			{ action: 'school_set', person: 'Tom', text: 'first kindergarten year' }
		]);
		expect(await changesOf('Tom ist 8 Jahre alt und in der 2. Klasse.')).toEqual([
			{ action: 'birthday_set', person: 'Tom', text: '8' },
			{ action: 'school_set', person: 'Tom', text: '2. Klasse' }
		]);
	});

	it.each([
		['Yara Stein would like a head torch', 'Yara Stein'],
		['Yara would like a head torch', 'Yara']
	])('reads the wish of somebody nobody knows yet: %s', async (text, person) => {
		expect(await changesOf(text)).toEqual([{ action: 'gift_wish', person, text: 'a head torch' }]);
	});

	it('plays a model slower than the timeout for a moment holding the cue', async () => {
		expect(DEMO_TOO_SLOW_CUE).toBe('[demo: too slow]');
		await expect(ask(`Tom wünscht sich Socken. ${DEMO_TOO_SLOW_CUE}`)).rejects.toBeInstanceOf(
			AssistantTimedOutError
		);
	});
});

const question = (text: string, findings: Finding[] = [], final = false) => {
	const { system, user, schema } = buildAskPrompt({
		question: text,
		today: '2026-12-02',
		findings,
		final,
		language: 'en'
	});
	return createDemoModel().complete({
		system,
		user,
		schema,
		signal: new AbortController().signal
	});
};

describe('createDemoModel, asked a question', () => {
	it('looks up the dates for a birthday cue, a name past the first word, else the longest word', async () => {
		const lookups = async (text: string) =>
			((await question(text)) as { lookups: unknown[] }).lookups;
		expect(await lookups('Wer hat bald Geburtstag?')).toEqual([
			{ tool: 'upcoming', argument: '30' }
		]);
		expect(await lookups('What does Lea wish for?')).toEqual([{ tool: 'person', argument: 'Lea' }]);
		expect(await lookups('where is the fondue?')).toEqual([{ tool: 'search', argument: 'fondue' }]);
	});

	it('answers with the first three records found and cites them', async () => {
		const lines = [
			'S1 [person · Lea Brunner]: Lea Brunner',
			'S2 [note · Lea Brunner · 2026-03-02 · private]: Moved to Bern',
			'S3 [gift · Lea Brunner]: idea: A fondue set',
			'S4 [todo · Lea Brunner]: Call'
		];
		expect(
			await question('What about Lea?', [{ lookup: { tool: 'person', argument: 'Lea' }, lines }])
		).toEqual({
			lookups: [],
			answer:
				'Lea Brunner: Lea Brunner\nLea Brunner: Moved to Bern\nLea Brunner: idea: A fondue set',
			sources: ['S1', 'S2', 'S3']
		});
	});

	it('cites a record about nobody, a private one too, without a name before it', async () => {
		const lines = [
			'S1 [stock]: Kite — 1 free',
			'S2 [stock · private]: Tent — 1 free',
			'S3 [note · Lea · private]: Moved'
		];
		expect(
			await question('where is the kite?', [
				{ lookup: { tool: 'search', argument: 'kite' }, lines }
			])
		).toEqual({
			lookups: [],
			answer: 'Kite — 1 free\nTent — 1 free\nLea: Moved',
			sources: ['S1', 'S2', 'S3']
		});
	});

	it('says it found nothing, in the question’s language, also on the last round', async () => {
		const nothing = [{ lookup: { tool: 'search' as const, argument: 'x' }, lines: [] }];
		expect(await question('Was wünscht sich Lea?', nothing)).toMatchObject({
			answer: 'Dazu habe ich in euren Einträgen nichts gefunden.',
			sources: []
		});
		expect(await question('What about Lea?', [], true)).toMatchObject({
			answer: 'I found nothing about that in your records.'
		});
	});
});

describe('createDemoModel rewriting a description', () => {
	const rewrite = (text: string) => {
		const { signal } = new AbortController();
		return createDemoModel().complete({ ...uniformPrompt('Kurz.', text), signal });
	};

	it.each([
		['Ein Spiel. Mit Karten.', 'Ein Spiel.'],
		['Was für ein Spiel! Toll.', 'Was für ein Spiel.'],
		['Who wins? You.', 'Who wins.'],
		['Ab 2.5 Jahren. Bunt.', 'Ab 2.5 Jahren.'],
		['Nur ein Satz.', 'Nur ein Satz.'],
		['Ein Spiel ohne Punkt', 'Ein Spiel ohne Punkt.'],
		['Ein <b>Spiel</b>', 'Ein ‹b›Spiel‹/b›.']
	])('answers the first sentence of %j', async (text, first) => {
		expect(await rewrite(text)).toEqual({ description: first });
	});

	it.each(['a'.repeat(600), `${'a'.repeat(599)}!`])(
		'keeps the answer to a full-length text within the limit',
		async (text) => {
			expect(await rewrite(text)).toEqual({ description: `${'a'.repeat(599)}.` });
		}
	);

	it('plays a slow model on its cue', async () => {
		await expect(rewrite(`Ein Spiel. ${DEMO_TOO_SLOW_CUE}`)).rejects.toBeInstanceOf(
			AssistantTimedOutError
		);
	});

	it('gives an answer the check refuses on its cue', async () => {
		const text = 'Ein Spiel. [demo: nonsense]';
		const answer = await rewrite(text);
		expect(answer).toEqual({ description: 'ab 99 Jahren' });
		expect(readUniform(answer, text)).toEqual({ ok: false, why: 'number' });
	});
});

describe('createDemoModel matching the gift stock', () => {
	const person = (name: string, note?: string) => ({
		...{ name, age: 7, next: null, kinship: [], ideas: [], given: [], school: null },
		notes: note === undefined ? [] : [note]
	});
	const item = (title: string): PromptItem => ({
		...{ title, note: null, ageFrom: null, ageTo: null, value: null, givenOn: null }
	});
	const ask = (
		subject: 'item' | 'person',
		people = ['Mia', 'Ben', 'Lea', 'Noah'].map((name) => person(name)),
		items = [item('Kite')],
		language: 'en' | 'de' = 'en'
	) => {
		const prompt = buildStockPrompt({ subject, people, items, today: '2026-12-20', language });
		return createDemoModel().complete({ ...prompt, signal: new AbortController().signal });
	};

	it('suggests the first three, in the language asked for', async () => {
		const read = readStockAnswer(await ask('item'));
		expect(read?.matches.map((one) => `${one.person} ${one.item}`)).toEqual([
			'P1 S1',
			'P2 S1',
			'P3 S1'
		]);
		expect(read?.matches[0]?.reason).toBe('Could suit Mia.');
		const items = ['Kite', 'Candle'].map(item);
		const german = readStockAnswer(await ask('person', [person('Mia')], items, 'de'));
		expect(german?.matches.map((one) => [one.item, one.reason])).toEqual([
			['S1', 'Könnte Mia gefallen.'],
			['S2', 'Könnte Mia gefallen.']
		]);
	});

	it('plays its failures on a cue in what is asked about, never in what is offered', async () => {
		const slow = `Kite ${DEMO_TOO_SLOW_CUE}`;
		await expect(ask('item', undefined, [item(slow)])).rejects.toBeInstanceOf(
			AssistantTimedOutError
		);
		expect(
			readStockAnswer(await ask('item', undefined, [item('Kite [demo: nonsense]')]))
		).toBeNull();
		const cued = await ask('person', [person('Mia')], [item(slow)]);
		expect(readStockAnswer(cued)?.matches).toHaveLength(1);
		await expect(ask('person', [person('Mia', DEMO_TOO_SLOW_CUE)])).rejects.toBeInstanceOf(
			AssistantTimedOutError
		);
	});
});
