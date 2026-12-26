import { ASK_MARKER } from '../../assistant/ask-prompt';
import type { ActionWord, Intent, RawChange } from '../../assistant/reading';
import {
	AssistantTimedOutError,
	type CompletionRequest,
	type LanguageModel
} from '../domain/assistant/ports';

// Scripted stand-in for a language model (`STELLA_ASSISTANT_DEMO`, docs/dev/07): fixed English and German cues, deterministic, names and words of time copied as the text writes them; *Ask* looks up once (date cue, else name, else longest word).

const MONTH =
	'(?:januar|january|februar|february|märz|march|april|mai|may|juni|june|juli|july|august|september|oktober|october|november|dezember|december)';

/** A moment holding this plays a model slower than the timeout, so the demo and e2e can show that failure. */
export const DEMO_TOO_SLOW_CUE = '[demo: too slow]';

const GIFT = /(?:wünscht sich|wishes for|would love|would like)\s+(.+)/i;
/** The day beside *Geburtstag* or *birthday*, before or after it. */
const BIRTHDAY = /\b(?:geburtstag|birthday)\b/i;
const DAY = new RegExp(
	`(?:am\\s+)?\\d{1,2}\\.\\s?\\d{1,2}\\.|(?:am\\s+|on\\s+)(?:the\\s+)?\\d{1,2}(?:\\.|st|nd|rd|th)?\\s*${MONTH}\\b`,
	'i'
);
const AGE = /(?:ist|is)\s+(?:jetzt\s+|now\s+)?(\d{1,3})\s+(?:jahre alt|years old)/i;
const SCHOOL =
	/\b(\d{1,2}\.\s?(?:kindergartenjahr|klasse|schuljahr)|(?:first|second|third|fourth|\d{1,2}(?:st|nd|rd|th))\s+(?:kindergarten year|grade|school year))\b/i;
const TODO = /^(?:erinnern|remind me|todo)\s*:\s*(.+)/i;
const PLAN = new RegExp(
	`\\b((?:im|in)\\s+${MONTH})\\b.*\\b(?:zoo|kino|cinema|ausflug|trip|museum)\\b`,
	'i'
);
const NOTE = /\b(?:zieht|moves|is moving|arbeitet|works|ist allergisch|is allergic)\b/i;
/** *Ich soll ihr bis Freitag das Rezept schicken*, *I need to send her the recipe by Friday*. */
const SEND_DE = /\bich soll (?:ihr|ihm) (bis \p{L}+) das (.+?) schicken$/iu;
const SEND_EN = /\bI need to send (?:her|him) (the .+?) (by \p{L}+)$/iu;
/** Clauses of one sentence that each tell of a change of their own. */
const CLAUSES = /,\s+(?:und\s+|and\s+)?(?=wünscht|would like|ich soll|I need)/;
const PRONOUN = /^(?:Sie|Er|She|He)\s+/;
const RENAME = /\b(?:(?:heisst|heißt|is called)\s+(?:jetzt|now)|is now called)\s+(.+)/i;

/** *Greta hat eine neue Nummer: 044 …*, *Jonas wohnt jetzt an der Rosenstrasse 4*. */
const NEW_NUMBER = /\b(?:neue Nummer|new number)[:,]?\s+(.+)/i;
const LIVES_AT = /\b(?:wohnt jetzt|now lives)\s+(?:an der|am|im|in der|at)\s+(.+)/i;
/** *Jonas arbeitet jetzt bei der Post*. */
const WORKS = /\b(?:arbeitet jetzt|now works)\s+(.+)/i;
const OLD_NUMBER = /\b(?:hat die Nummer|has the number)\s+(.+?)\s+(?:nicht mehr|no longer)$/i;
const DIED = /\b(?:ist\s+(.*?)\s*gestorben|died\s*(.*))$/i;
/** *Lea ist die Schwester von Ben*. */
const SISTER = /\b(?:ist die Schwester von|is the sister of)\s+(.+)/i;
/** *Elias ist nicht der Onkel, sondern der Götti von Theo*. */
const GODFATHER =
	/\b(?:ist nicht der Onkel, sondern der (?:Götti|Pate) von|is not the uncle but the godfather of)\s+(.+)/i;
/** *Lea hat sich gestern von Ben getrennt*. */
const SPLIT_UP = /\bhat sich (?:(\p{L}+) )?von\s+(.+?)\s+getrennt$/iu;
/** *Elias ist nicht der Onkel von Theo*. */
const NOT_UNCLE = /\b(?:ist nicht der Onkel von|is not the uncle of)\s+(.+)/i;
/** *Lea ist nicht mehr im Kreis Chor*, *Lea trägt den Tag velo nicht mehr*. */
const OUT_OF_CIRCLE = /\b(?:ist nicht mehr im Kreis|is no longer in the circle)\s+(.+)/i;
const LOST_TAG = /\b(?:trägt den Tag|has the tag)\s+(.+?)\s+(?:nicht mehr|no longer)$/i;
/** *Lea ist jetzt im Kreis Chor*, *Lea bekommt den Tag velo*. */
const IN_CIRCLE = /\b(?:ist jetzt im Kreis|is now in the circle)\s+(.+)/i;
const HAS_TAG = /\b(?:bekommt den Tag|gets the tag)\s+(.+)/i;
/** *Lea ist dieselbe Person wie Ben*. */
const SAME_PERSON = /\b(?:ist dieselbe Person wie|is the same person as)\s+(.+)/i;

/** *Archiviere Hans Brunner*, *Lösch Felix Berger*: the whole person, by first or full name. */
const PERSON_AWAY =
	/^(Archiviere|Archive|Lösch|Lösche|Delete)\s+(\p{Lu}\p{L}*(?:\s\p{Lu}\p{L}*)?)$/u;
/** *Felix Berger bitte ganz löschen*, *Please delete Felix Berger altogether*. */
const PERSON_GONE =
	/^(?:(\p{Lu}\p{L}*(?:\s\p{Lu}\p{L}*)?) bitte ganz löschen|Please delete (\p{Lu}\p{L}*(?:\s\p{Lu}\p{L}*)?) altogether)$/u;
/** A change the assistant cannot make yet: *Lea hat mir einen Kaktus geschenkt*. */
const GAVE_ME =
	/^(\p{Lu}\p{L}*(?:\s\p{Lu}\p{L}*)?)\s+(?:hat mir|gave me)\s+(?:einen|eine|ein|a|an)\s+(.+?)(?:\s+geschenkt)?$/u;

/** *Das Teleskop für Oskar ist gekauft*, *The telescope for Oskar is bought*. */
const BOUGHT =
	/^(?:(?:Das|Der|Die|The)\s+)?(.+?)\s+(?:für|for)\s+(\p{Lu}\p{L}*)\s+(?:ist gekauft|is bought)$/iu;
/** *Das Rezept an Nina ist verschickt*, *The recipe to Nina is sent*. */
const SENT =
	/^(?:(?:Das|Der|Die|The)\s+)?(.+?)\s+(?:an|to)\s+(\p{Lu}\p{L}*)\s+(?:ist verschickt|is sent)$/iu;
/** *Lösch die Geschenkidee Teleskop bei Oskar*, *Delete the gift idea telescope of Oskar*. */
const REMOVE =
	/^(?:Lösch|Lösche|Delete|Remove)\s+(?:(?:die|das|den|the)\s+)?(Geschenkidee|To-do|Ausflug|Notiz|Jahrestag|gift idea|to-do|outing|note|yearly date)\s+(.+?)\s+(?:bei|of|for)\s+(\p{Lu}\p{L}*)$/iu;
const REMOVED = {
	geschenkidee: 'gift_remove',
	'gift idea': 'gift_remove',
	'to-do': 'todo_remove',
	ausflug: 'outing_remove',
	outing: 'outing_remove',
	notiz: 'note_remove',
	note: 'note_remove',
	jahrestag: 'yearly_date_remove',
	'yearly date': 'yearly_date_remove'
} as const satisfies Record<string, ActionWord>;

/** A change to a record already there, with its own person, as the text words it. */
function recordChangeOf(sentence: string): RawChange[] {
	const away = PERSON_AWAY.exec(sentence);
	if (away) {
		const action = /^archiv/i.test(away[1] ?? '') ? 'person_archive' : 'person_delete';
		return [change(action, { person: away[2] ?? null })];
	}
	const gone = PERSON_GONE.exec(sentence);
	if (gone) return [change('person_delete', { person: gone[1] ?? gone[2] ?? null })];
	const [, giver, thing] = GAVE_ME.exec(sentence) ?? [];
	if (giver && thing) return [change('gift_given', { person: 'me', other: giver, text: thing })];
	const bought = BOUGHT.exec(sentence);
	if (bought)
		return [change('gift_bought', { person: bought[2] ?? null, text: bought[1] ?? null })];
	const sent = SENT.exec(sentence);
	if (sent) return [change('todo_done', { person: sent[2] ?? null, text: sent[1] ?? null })];
	const removed = REMOVE.exec(sentence);
	const action =
		removed && Object.entries(REMOVED).find(([noun]) => noun === removed[1]?.toLowerCase())?.[1];
	return removed && action
		? [change(action, { person: removed[3] ?? null, text: removed[2] ?? null })]
		: [];
}

// A gift handed over, and the product lines of a pasted order: *Teapot (1)*.
const GIVEN = /\b(?:schenken wir|schenke ich|geschenkt|we give|we gave|i gave)\b/i;
const ORDER_LINE = /^\s*(.+?)\s*\(\d+\)\s*$/;
/** The words of time of a gift, handed over as the text says them. */
const GIFT_WHEN = /\b(?:gestern|yesterday|heute|today)\b/i;
// Gifts a person received, listed in one sentence: *hat @Lea ein Buch und eine Tasse erhalten*.
const RECEIVED = /\bhat\s+(@?\p{L}+)\s+(.+?)\s+(?:erhalten|bekommen)\b/iu;
// A gift one person handed another: *hat @Alex dem @Ben Karten geschenkt*.
const HANDED = /\bhat\s+(@?\p{L}+)\s+(?:dem|der|den)\s+(@?\p{L}+)\s+(.+?)\s+geschenkt\b/iu;
// A gift for an occasion, both people named without an @: *Clara Muster hat zu Weihnachten Leo das Buch Momo geschenkt*.
const FOR_OCCASION =
	/^(\p{Lu}\p{L}+(?:\s\p{Lu}\p{L}+)?)\s+hat\s+(zu Weihnachten|zum Geburtstag)\s+(\p{Lu}\p{L}+)\s+(?:das Buch\s+)?(.+?)\s+geschenkt$/u;
// A gift handed to somebody on a day: *Anna hat Leo gestern einen Drachen geschenkt*.
const HANDED_ON =
	/^(\p{Lu}\p{L}+(?:\s\p{Lu}\p{L}+)?)\s+hat\s+(\p{Lu}\p{L}+)\s+(gestern|heute)\s+(?:ein|eine|einen)\s+(.+?)\s+geschenkt$/u;
// A gift the household handed somebody on a day: *Wir haben Oskar gestern ein Teleskop geschenkt*.
const WE_GAVE =
	/^Wir haben\s+(\p{Lu}\p{L}+)\s+(gestern|heute)\s+(?:ein|eine|einen)\s+(.+?)\s+geschenkt$/u;
const GAVE =
	/^(\p{Lu}\p{L}+(?:\s\p{Lu}\p{L}+)?)\s+gave\s+(\p{Lu}\p{L}+)\s+(?:a|an|the book)\s+(.+?)\s+(yesterday|today|for Christmas)$/u;
const LIST_SEPARATOR = /\s*,\s*|\s+und\s+/i;
const ARTICLE = /^(?:ein|eine|einen|einem)\s+/i;

/** Where a sentence says a name: an @, a subject before its verb, or the word after *mit*, *heute*, *gave*. */
const NAMES = [
	/(@\p{L}[\p{L}\p{N}]*)/gu,
	/(?:^|\s)(\p{Lu}\p{L}+(?:\s\p{Lu}\p{L}+)?)\s+(?:zieht|moves|arbeitet|works|ist|is|hat|has|trägt|wünscht|wishes|would|heisst|heißt|wohnt|bekommt|gets|now lives|now works|died)\b/gu,
	/\b(?:[Mm]it|[Ww]ith|heute|[Gg]ave|[Cc]all|has|hat)\s+(\p{Lu}\p{L}+)/gu
];

const namesIn = (text: string) =>
	NAMES.flatMap((pattern) => [...text.matchAll(pattern)])
		.sort((a, b) => a.index - b.index)
		.flatMap((match) => match[1] ?? [])
		.filter((name) => !PRONOUN.test(`${name} `));

const change = (action: ActionWord, fields: Partial<RawChange>): RawChange => ({
	person: null,
	other: null,
	relation: null,
	text: null,
	when: null,
	...fields,
	action
});

const giftWhenOf = (text: string) => GIFT_WHEN.exec(text)?.[0] ?? null;

/** A moment that gives a gift: one given gift per product line of the order, each once. */
function givenGiftsOf(moment: string, person: string | null): RawChange[] {
	if (!GIVEN.test(moment)) return [];
	const titles = new Set(moment.split('\n').flatMap((line) => ORDER_LINE.exec(line)?.[1] ?? []));
	return [...titles].map((text) =>
		change('gift_given', { person, text, when: giftWhenOf(moment) })
	);
}

const listed = (list: string) =>
	list
		.split(LIST_SEPARATOR)
		.map((part) => part.replace(ARTICLE, '').trim())
		.filter(Boolean);

/** Gifts a sentence tells of: received, handed from one to another, or given for an occasion. */
function toldGiftsOf(sentence: string): RawChange[] {
	const when = giftWhenOf(sentence);
	const received = RECEIVED.exec(sentence);
	if (received)
		return listed(received[2] ?? '').map((text) =>
			change('gift_given', { person: received[1] ?? null, text, when })
		);
	const handed = HANDED.exec(sentence);
	if (handed)
		return listed(handed[3] ?? '').map((text) =>
			change('gift_given', { person: handed[2] ?? null, other: handed[1] ?? null, text, when })
		);
	const [, receiver, day, gift] = WE_GAVE.exec(sentence) ?? [];
	if (receiver && day && gift)
		return [change('gift_given', { person: receiver, text: gift, when: day })];
	const handedOn = HANDED_ON.exec(sentence) ?? GAVE.exec(sentence);
	if (handedOn) {
		const [, other, person, first, second] = handedOn;
		// German names the day before the thing, English after it.
		const [said, text] = handedOn[0].includes(' gave ') ? [second, first] : [first, second];
		return [
			change('gift_given', {
				person: person ?? null,
				other: other ?? null,
				text: text ?? null,
				when: said ?? null
			})
		];
	}
	const [, other, occasion, person, text] = FOR_OCCASION.exec(sentence) ?? [];
	return other && occasion && person && text
		? [change('gift_given', { person, other, text, when: occasion })]
		: [];
}

/** The person facts a sentence states: a birthday (with the age said), a school stage. */
function factsOf(sentence: string, person: string): RawChange[] {
	const day = BIRTHDAY.test(sentence) ? (DAY.exec(sentence)?.[0] ?? null) : null;
	const age = AGE.exec(sentence)?.[1] ?? null;
	const school = SCHOOL.exec(sentence)?.[1];
	return [
		...(day || age ? [change('birthday_set', { person, when: day, text: age })] : []),
		...(school ? [change('school_set', { person, text: school })] : [])
	];
}

/** What a sentence says of a couple, a godfather, a circle, a tag, or somebody entered twice. */
function relatedOf(sentence: string, person: string): RawChange[] {
	const godchild = GODFATHER.exec(sentence)?.[1];
	if (godchild) {
		const both = { person, other: godchild };
		return [
			change('relation_remove', { ...both, relation: 'aunt_uncle' }),
			change('relation_set', { ...both, relation: 'godparent' })
		];
	}
	const nephew = NOT_UNCLE.exec(sentence)?.[1];
	if (nephew) return [change('relation_remove', { person, other: nephew, relation: 'aunt_uncle' })];
	const [, when, other] = SPLIT_UP.exec(sentence) ?? [];
	if (other) return [change('relation_ended', { person, other, when: when ?? null })];
	const circle = IN_CIRCLE.exec(sentence)?.[1];
	if (circle) return [change('circle_join', { person, text: circle })];
	const tag = HAS_TAG.exec(sentence)?.[1];
	if (tag) return [change('tag_add', { person, text: tag })];
	const left = OUT_OF_CIRCLE.exec(sentence)?.[1];
	if (left) return [change('circle_leave', { person, text: left })];
	const lost = LOST_TAG.exec(sentence)?.[1];
	if (lost) return [change('tag_remove', { person, text: lost })];
	const same = SAME_PERSON.exec(sentence)?.[1];
	return same ? [change('person_merge', { person, other: same })] : [];
}

function changesOf(sentence: string, person: string): RawChange[] {
	const gift = GIFT.exec(sentence);
	if (gift) return [change('gift_wish', { person, text: gift[1] ?? null })];
	const facts = factsOf(sentence, person);
	if (facts.length > 0) return facts;
	const renamed = RENAME.exec(sentence);
	if (renamed) return [change('rename', { person, text: renamed[1] ?? null })];
	const sibling = SISTER.exec(sentence);
	if (sibling)
		return [change('relation_set', { person, other: sibling[1] ?? null, relation: 'sibling' })];
	const related = relatedOf(sentence, person);
	if (related.length > 0) return related;
	const value = NEW_NUMBER.exec(sentence) ?? LIVES_AT.exec(sentence) ?? WORKS.exec(sentence);
	if (value) return [change('contact_set', { person, text: value[1] ?? null })];
	const old = OLD_NUMBER.exec(sentence);
	if (old) return [change('contact_remove', { person, text: old[1] ?? null })];
	const died = DIED.exec(sentence);
	if (died) return [change('person_died', { person, when: died[1] || died[2] || null })];
	const todo = TODO.exec(sentence);
	if (todo) return [change('todo_add', { person, text: todo[1] ?? null })];
	const send = SEND_DE.exec(sentence);
	if (send)
		return [change('todo_add', { person, text: `${send[2]} schicken`, when: send[1] ?? null })];
	const toSend = SEND_EN.exec(sentence);
	if (toSend)
		return [change('todo_add', { person, text: `Send ${toSend[1]}`, when: toSend[2] ?? null })];
	const plan = PLAN.exec(sentence);
	if (plan) return [change('outing_add', { person, text: sentence, when: plan[1] ?? null })];
	if (!NOTE.test(sentence)) return [];
	// The fact is filed on the person, so it needs no pronoun.
	const fact = sentence.replace(PRONOUN, '');
	return [change('note_add', { person, text: fact.charAt(0).toUpperCase() + fact.slice(1) })];
}

const UPCOMING_CUE = /birthday|geburtstag|coming up|upcoming|demnächst|bald/i;
const GERMAN = /\b(?:was|wer|wann|wie|wo|hat|ist|sich|der|die|das|und)\b/i;
const RECORD_LINE = /^(S\d+) \[\w+ · ([^·\]]+?)(?: · [^\]]*)?\]: (.*)$/gm;

/** The one lookup a question gets: a date cue, else a capitalised name past the first word. */
function lookupFor(question: string) {
	if (UPCOMING_CUE.test(question)) return { tool: 'upcoming', argument: '30' };
	const words = question.match(/\p{L}+/gu) ?? [];
	const name = words.slice(1).find((word) => /^\p{Lu}/u.test(word));
	if (name) return { tool: 'person', argument: name };
	const longest = [...words].sort((a, b) => b.length - a.length)[0];
	return { tool: 'search', argument: longest ?? question };
}

function answerQuestion(user: string, mayLookUp: boolean) {
	const question = /<question>\n([\s\S]*?)\n<\/question>/.exec(user)?.[1] ?? '';
	if (mayLookUp && user.includes('Nothing looked up yet.'))
		return { lookups: [lookupFor(question)], answer: '', sources: [] };
	const found = [...user.matchAll(RECORD_LINE)].slice(0, 3);
	const german = GERMAN.test(question);
	if (found.length === 0)
		return {
			lookups: [],
			answer: german
				? 'Dazu habe ich in euren Einträgen nichts gefunden.'
				: 'I found nothing about that in your records.',
			sources: []
		};
	return {
		lookups: [],
		answer: found.map(([, , person, text]) => `${person}: ${text}`).join('\n'),
		sources: found.map(([, ref]) => ref)
	};
}

/** What the demo reads out of a text, in the shape the product asks a model for. */
function readingOf(user: string): { intent: Intent; changes: RawChange[] } {
	const text = /<text>\n([\s\S]*)\n<\/text>$/.exec(user)?.[1] ?? '';
	if (text.includes(DEMO_TOO_SLOW_CUE)) throw new AssistantTimedOutError();
	// Only a text ending in `?` with no full stop asks, so a date (14.6.) or an earlier sentence makes it a moment.
	if (/\?$/.test(text.trim()) && !text.trim().slice(0, -1).includes('.'))
		return { intent: 'question', changes: [] };
	const sentences = text
		// A full stop after a digit is a date's (14.6.) or an ordinal's (1. Klasse), not a sentence's end.
		.split(/(?<=[^\d.]\.)\s+/)
		.flatMap((sentence) => sentence.split(CLAUSES))
		.map((sentence) => sentence.replace(/\.$/, '').trim());
	const gifts = sentences.flatMap(toldGiftsOf);
	const names = [
		...new Set([
			...namesIn(text),
			...gifts.flatMap(({ person, other }) => [person, other]).filter((name) => name !== null)
		])
	];
	const changes = sentences.flatMap((sentence) => {
		const records = recordChangeOf(sentence);
		if (records.length > 0) return records;
		const told = toldGiftsOf(sentence);
		if (told.length > 0) return told;
		const person =
			namesIn(sentence)[0] ?? names.find((name) => sentence.includes(name)) ?? names[0];
		return person ? changesOf(sentence, person) : [];
	});
	const all = [...changes, ...givenGiftsOf(text, names[0] ?? null)];
	return { intent: all.length > 0 ? 'change' : 'moment', changes: all };
}

export function createDemoModel(): LanguageModel {
	return {
		async complete({ system, user, schema }: CompletionRequest) {
			return system.startsWith(ASK_MARKER)
				? answerQuestion(user, JSON.stringify(schema).includes('"lookups"'))
				: readingOf(user);
		}
	};
}
