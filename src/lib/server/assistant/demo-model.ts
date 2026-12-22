import { ASK_MARKER } from '../../assistant/ask-prompt';
import type { GiftOccasionPreset } from '../../gifts/gifts';
import { MOMENT_PEOPLE_TOOL, PROPOSE_PREFIX, type ToolCall } from '../../assistant/tools';
import {
	AssistantTimedOutError,
	type CompletionRequest,
	type ConversationRequest,
	type LanguageModel,
	type ModelTurn
} from '../domain/assistant/ports';

// Scripted stand-in for a language model (`STELLA_ASSISTANT_DEMO`, docs/dev/07): fixed English and German cues, deterministic, names people by first name only and passes an unknown subject through; *Ask* looks up once (date cue, else name, else longest word).

const MONTHS: Record<string, number> = {
	januar: 1,
	january: 1,
	februar: 2,
	february: 2,
	märz: 3,
	march: 3,
	april: 4,
	mai: 5,
	may: 5,
	juni: 6,
	june: 6,
	juli: 7,
	july: 7,
	august: 8,
	september: 9,
	oktober: 10,
	october: 10,
	november: 11,
	dezember: 12,
	december: 12
};

/** A moment holding this plays a model slower than the timeout, so the demo and e2e can show that failure. */
export const DEMO_TOO_SLOW_CUE = '[demo: too slow]';

const GIFT = /(?:wünscht sich|wishes for|would love)\s+(.+)/i;
const BIRTHDAY =
	/(\d{1,2})\.\s?(\d{1,2})\.?.*(?:geburtstag|birthday)|(?:geburtstag|birthday).*?(\d{1,2})\.\s?(\d{1,2})\./i;
const BIRTHDAY_NAMED =
	/(?:am\s+(\d{1,2})\.\s*([a-zä]+)\s+geburtstag|birthday\s+on\s+(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]+))/i;
const AGE = /(?:ist|is)\s+(?:jetzt\s+|now\s+)?(\d{1,3})\s+(?:jahre alt|years old)/i;
const SCHOOL =
	/\b(\d{1,2}\.\s?(?:kindergartenjahr|klasse|schuljahr)|(?:first|second|third|fourth|\d{1,2}(?:st|nd|rd|th))\s+(?:kindergarten year|grade|school year))\b/i;
const TODO = /^(?:erinnern|remind me|todo)\s*:\s*(.+)/i;
const PLAN = /\b(?:im|in)\s+([a-zä]+)\b.*\b(?:zoo|kino|cinema|ausflug|trip|museum)\b/i;
const NOTE = /\b(?:zieht|moves|arbeitet|works|ist allergisch|is allergic)\b/i;

// A gift handed over, and the product lines of a pasted order: *Teapot (1)*.
const GIVEN = /\b(?:schenken wir|schenke ich|geschenkt|we give|we gave|i gave)\b/i;
const ORDER_LINE = /^\s*(.+?)\s*\(\d+\)\s*$/;
/** The words of time of a gift, handed over as the text says them. */
const GIFT_WHEN = /\b(?:gestern|yesterday|heute|today)\b/i;
// Gifts a person received, listed in one sentence: *hat @Lea ein Buch und eine Tasse erhalten*.
const RECEIVED = /\bhat\s+@?\p{L}+\s+(.+?)\s+(?:erhalten|bekommen)\b/iu;
// A gift one person handed another: *hat @Alex dem @Ben Karten geschenkt*.
const HANDED = /\bhat\s+@?\p{L}+\s+(?:dem|der|den)\s+@?\p{L}+\s+(.+?)\s+geschenkt\b/iu;
// A gift for an occasion, both people named without an @: *Clara Muster hat zu Weihnachten Leo das Buch Momo geschenkt*.
const FOR_OCCASION =
	/^(\p{Lu}\p{L}+(?:\s\p{Lu}\p{L}+)?)\s+hat\s+(zu Weihnachten|zum Geburtstag)\s+(\p{Lu}\p{L}+)\s+(?:das Buch\s+)?(.+?)\s+geschenkt$/u;
const LIST_SEPARATOR = /\s*,\s*|\s+und\s+/i;
const ARTICLE = /^(?:ein|eine|einen|einem)\s+/i;
const OCCASION_CUES: readonly (readonly [RegExp, GiftOccasionPreset])[] = [
	[/geburtstag|birthday/i, 'birthday'],
	[/weihnacht|christmas/i, 'christmas']
];

/** A sentence's subject when it opens on a name and a cue, known or not: *Lea zieht nach Bern*. */
const SUBJECT =
	/^(\p{Lu}\p{Ll}+)\s+(?:zieht|moves|arbeitet|works|ist allergisch|is allergic|wünscht sich|wishes for)\b/u;

const two = (n: number) => String(n).padStart(2, '0');

function monthAfter(today: string, month: number): string {
	const [year, now] = today.split('-').map(Number);
	return `${month < now ? year + 1 : year}-${two(month)}`;
}

const giftWhenOf = (text: string) => GIFT_WHEN.exec(text)?.[0] ?? null;

/** A moment that gives a gift: one given gift per product line of the order, each once. */
function givenGiftsOf(moment: string, name: string) {
	if (!GIVEN.test(moment)) return [];
	const titles = new Set(moment.split('\n').flatMap((line) => ORDER_LINE.exec(line)?.[1] ?? []));
	const when = giftWhenOf(moment);
	const occasion = OCCASION_CUES.find(([cue]) => cue.test(moment))?.[1] ?? null;
	return [...titles].map((text) => ({
		name,
		ref: null,
		kind: 'gift',
		text,
		when,
		given: true,
		occasion
	}));
}

/** A sentence listing gifts a person received: one given gift each, its words kept (a *von …* too). */
function receivedGiftsOf(sentence: string, name: string) {
	const list = RECEIVED.exec(sentence)?.[1];
	if (!list) return [];
	const when = giftWhenOf(sentence);
	return list
		.split(LIST_SEPARATOR)
		.map((part) => part.replace(ARTICLE, '').trim())
		.filter(Boolean)
		.map((text) => ({
			name,
			ref: null,
			kind: 'gift',
			text,
			when,
			given: true,
			occasion: null
		}));
}

/** A gift one person handed another, put on the first name the sentence says, as a small live model did (2026-12-21); Stella's role check moves it. */
function handedGiftsOf(sentence: string, name: string) {
	const list = HANDED.exec(sentence)?.[1];
	if (!list) return [];
	const when = giftWhenOf(sentence);
	return list
		.split(LIST_SEPARATOR)
		.map((part) => part.replace(ARTICLE, '').trim())
		.filter(Boolean)
		.map((text) => ({
			name,
			ref: null,
			kind: 'gift',
			text,
			when,
			given: true,
			occasion: null,
			from: null
		}));
}

/** A gift for an occasion, giver and recipient named as the sentence writes them. */
function occasionGiftsOf(sentence: string) {
	const [, from, when, name, text] = FOR_OCCASION.exec(sentence) ?? [];
	if (!from || !when || !name || !text) return [];
	return [
		{
			name,
			ref: null,
			kind: 'gift',
			text,
			when,
			given: true,
			occasion: null,
			from: { name: from, ref: null }
		}
	];
}

/** The person facts a sentence states: a birthday (with the age said), a school stage. */
function factsOf(sentence: string, base: Record<string, unknown>) {
	const named = BIRTHDAY_NAMED.exec(sentence);
	const dotted = named ? null : BIRTHDAY.exec(sentence);
	const age = AGE.exec(sentence);
	const [day, month] = named
		? [Number(named[1] ?? named[3]), MONTHS[(named[2] ?? named[4]).toLowerCase()]]
		: dotted
			? (dotted[1] ? [dotted[1], dotted[2]] : [dotted[3], dotted[4]]).map(Number)
			: [null, null];
	const facts = [];
	if (month || age)
		facts.push({
			...base,
			kind: 'birthday',
			text: '',
			day: month && day ? `--${two(month)}-${two(day)}` : null,
			age: age ? Number(age[1]) : null
		});
	const school = SCHOOL.exec(sentence);
	if (school) facts.push({ ...base, kind: 'school', text: school[1] });
	return facts;
}

function itemsOf(sentence: string, name: string, today: string) {
	const base = {
		name,
		ref: null,
		day: null,
		month: null,
		dateKind: null,
		given: false,
		occasion: null
	};
	const gift = GIFT.exec(sentence);
	if (gift) return [{ ...base, kind: 'gift', text: gift[1] }];
	const facts = factsOf(sentence, base);
	if (facts.length > 0) return facts;
	const todo = TODO.exec(sentence);
	if (todo) return [{ ...base, kind: 'todo', text: todo[1] }];
	const plan = PLAN.exec(sentence);
	if (plan && MONTHS[plan[1].toLowerCase()])
		return [
			{
				...base,
				kind: 'plan',
				text: sentence,
				month: monthAfter(today, MONTHS[plan[1].toLowerCase()])
			}
		];
	if (NOTE.test(sentence)) return [{ ...base, kind: 'note', text: sentence }];
	return [];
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

/** What the demo reads out of a moment: who it is about and what to propose. */
function sortingOf(user: string) {
	const today = /Today is \w+, (\d{4}-\d{2}-\d{2})\./.exec(user)?.[1] ?? '2000-01-01';
	const firstNames = [...user.matchAll(/^P\d+: (\S+)/gm)].map((m) => m[1]);
	const moment = /<moment>\n([\s\S]*)\n<\/moment>$/.exec(user)?.[1] ?? '';
	if (moment.includes(DEMO_TOO_SLOW_CUE)) throw new AssistantTimedOutError();
	// A mention reads `@FirstLast`, so a first name right after an @ counts too.
	const says = (text: string, first: string) => new RegExp(`\\b${first}\\b|@${first}`).test(text);
	const named = (text: string) => firstNames.find((first) => says(text, first));
	/** The name the text says first, by where it stands. */
	const firstSaid = (text: string) =>
		firstNames
			.filter((first) => first !== undefined && says(text, first))
			.sort((a, b) => text.search(new RegExp(`@?${a}`)) - text.search(new RegExp(`@?${b}`)))[0];
	const known = firstNames.filter((first) => says(moment, first));
	const sentences = moment
		// A full stop after a digit is a date's (14.6.) or an ordinal's (1. Klasse), not a sentence's end.
		.split(/(?<=[^\d.]\.)\s+/)
		.map((sentence) => sentence.replace(/\.$/, '').trim());
	const strangers = sentences.flatMap((sentence) => SUBJECT.exec(sentence)?.[1] ?? []);
	const people = [...new Set([...known, ...strangers])];
	const items = sentences.flatMap((sentence) => {
		const name = named(sentence) ?? SUBJECT.exec(sentence)?.[1] ?? people[0];
		return name
			? [
					...itemsOf(sentence, name, today),
					...receivedGiftsOf(sentence, name),
					...handedGiftsOf(sentence, firstSaid(sentence) ?? name),
					...occasionGiftsOf(sentence)
				]
			: [];
	});
	const giver = named(moment) ?? people[0];
	const given = giver ? givenGiftsOf(moment, giver) : [];
	return { people: people.map((name) => ({ name, ref: null })), items: [...items, ...given] };
}

/** The sorting as the calls a model makes through the shared tools. */
function callsOf({ people, items }: ReturnType<typeof sortingOf>): ToolCall[] {
	const calls = [
		...(people.length > 0 ? [{ name: MOMENT_PEOPLE_TOOL, arguments: { people } }] : []),
		...items.map(({ kind, ...item }) => ({ name: `${PROPOSE_PREFIX}${kind}`, arguments: item }))
	];
	return calls.map((call, index) => ({ id: `demo_${index}`, ...call }));
}

const contentOf = (request: ConversationRequest, role: 'system' | 'user') =>
	request.messages.find((message) => message.role === role)?.content ?? '';

export function createDemoModel(): LanguageModel {
	return {
		async complete({ system, user, schema }: CompletionRequest) {
			if (!system.startsWith(ASK_MARKER)) throw new Error('The demo sorts through converse.');
			return answerQuestion(user, JSON.stringify(schema).includes('"lookups"'));
		},
		async converse(request): Promise<ModelTurn> {
			// Like the live model (recorded 2026-12-20): the people alone first, the items once that call
			// is answered; it never looks anything up.
			const calls = callsOf(sortingOf(contentOf(request, 'user')));
			const answered = request.messages.some((message) => message.role === 'tool');
			const naming = (call: ToolCall) => call.name === MOMENT_PEOPLE_TOOL;
			const firstTurn = calls.some(naming) ? calls.filter(naming) : calls;
			return {
				content: '',
				toolCalls: answered ? calls.filter((call) => !naming(call)) : firstTurn
			};
		}
	};
}
