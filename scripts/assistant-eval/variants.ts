import type { LanguageModel } from '../../src/lib/server/domain/assistant/ports';
import { peopleTheTextMayMean } from '../../src/lib/assistant/people';
import {
	ACTION_WORDS,
	changeSchema,
	fencedText,
	PROMPT_PARTS,
	type ActionWord
} from '../../src/lib/assistant/reading';
import { PEOPLE } from './household';
import { sorted, type Actual } from './settle';

// The prompts and shapes compared (docs/dev/concepts/assistant-actions.md §5); a new idea is one more entry in VARIANTS.

export interface Reading {
	/** Null where the variant does not tell what the text is. */
	intent: string | null;
	changes: Actual[];
}
export interface Variant {
	describe: string;
	reasoning?: 'low';
	read(model: LanguageModel, text: string, today: string, signal: AbortSignal): Promise<Reading>;
}

// --- one flat list of changes, names and times in the text's own words
const ALL_WORDS = Object.keys(ACTION_WORDS) as ActionWord[];
const { head: HEAD, intent: INTENT, fields: FIELDS, rules: RULES, actionList } = PROMPT_PARTS;

/** The changes come first; `json-intent-first` is the other order. */
const answerSchema = (words: readonly string[]) => ({
	type: 'object',
	properties: {
		changes: { type: 'array', items: changeSchema(words) },
		question: { type: 'boolean' }
	},
	required: ['changes', 'question'],
	additionalProperties: false
});
const ANSWER = `changes: everything in the text that belongs in the address book: a gift, a wish, a fact, a task, a
correction, a removal. [] when the text only tells what happened or only asks something.
question: true when the member wants to know or be shown something from the address book, else false.`;

/** The same examples in the shape with the changes first. */
const EXAMPLES = PROMPT_PARTS.examples.replace(
	/\{"intent":"(\w+)","changes":(\[.*\])\}/g,
	(_, intent: string, changes: string) =>
		`{"changes":${changes},"question":${intent === 'question'}}`
);
const system = (words: readonly ActionWord[], examples: boolean) =>
	[HEAD, ANSWER, FIELDS, actionList(words), RULES, ...(examples ? [EXAMPLES] : [])].join('\n\n');
const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null;

/** Another shape's changes settled by the shipped rules, as if the product's own model had answered with them. */
async function readingOf(
	answer: unknown,
	text: string,
	today: string,
	signal: AbortSignal
): Promise<Reading> {
	const read = isRecord(answer) ? answer : {};
	const replay: LanguageModel = {
		complete: async () => ({
			intent: 'change',
			changes: Array.isArray(read.changes) ? read.changes : []
		})
	};
	const { changes } = await sorted(replay, text, today, signal);
	return {
		intent: changes.length ? 'change' : read.question === true ? 'question' : 'moment',
		changes
	};
}

/** The product: its prompt, its reader and its settling, in one call. */
const product: Variant = {
	describe: 'The shipped *Sort it out*',
	read: sorted
};

function json(options: {
	describe: string;
	examples: boolean;
	people?: boolean;
	reasoning?: 'low';
	bust?: boolean;
}): Variant {
	return {
		describe: options.describe,
		...(options.reasoning && { reasoning: options.reasoning }),
		async read(model, text, today, signal) {
			const people = options.people
				? `People the text may mean: ${
						peopleTheTextMayMean(PEOPLE, text, [])
							.map((p) => p.displayName)
							.join(', ') || '(none known)'
					}.\n\n`
				: '';
			const lead = options.bust ? `Request ${crypto.randomUUID()}.\n\n` : '';
			const answer = await model.complete({
				signal,
				system: lead + system(ALL_WORDS, options.examples),
				user: people + fencedText(text),
				schema: answerSchema(ALL_WORDS)
			});
			return readingOf(answer, text, today, signal);
		}
	};
}

/** What the evaluation chose; now the product's own prompt, so the two differ in nothing but the name. */
const intentFirst: Variant = {
	...product,
	describe: 'As json-examples, but the answer names the intent before the changes: the product'
};

// --- the model works the day out itself
const modelDates: Variant = {
	describe: 'As json (no examples), but the model works out the day (YYYY-MM-DD) from today',
	async read(model, text, today, signal) {
		const weekday = new Date(`${today}T00:00:00Z`).toLocaleDateString('en', {
			weekday: 'long',
			timeZone: 'UTC'
		});
		const prompt = system(ALL_WORDS, false).replace(
			/- when: the words of time[\s\S]*?null if none\./,
			'- when: the day as YYYY-MM-DD, worked out from today; YYYY-MM if only a month is said; --MM-DD for a yearly day without its year. An occasion without a year means the one nearest to today, before or after; Christmas is 24 December. null if no time is said.'
		);
		const answer = await model.complete({
			signal,
			system: prompt,
			user: `Today is ${weekday}, ${today}.\n\n${fencedText(text)}`,
			schema: answerSchema(ALL_WORDS)
		});
		return readingOf(answer, text, today, signal);
	}
};

// --- first what it is about, then only the actions for that
const GROUPS = {
	gifts: ['gift_given', 'gift_wish', 'gift_bought', 'gift_remove'],
	tasks: ['todo_add', 'todo_done', 'todo_remove', 'outing_add', 'outing_done', 'outing_remove'],
	facts: [
		'note_add',
		'note_remove',
		'yearly_date_add',
		'yearly_date_remove',
		'birthday_set',
		'school_set',
		'contact_set',
		'contact_remove'
	],
	people: [
		'rename',
		'person_add',
		'person_died',
		'person_archive',
		'person_delete',
		'person_merge'
	],
	links: [
		'relation_set',
		'relation_ended',
		'relation_remove',
		'circle_join',
		'circle_leave',
		'circle_create',
		'circle_rename',
		'circle_role',
		'tag_add',
		'tag_remove'
	]
} as const satisfies Record<string, readonly ActionWord[]>;
type Group = keyof typeof GROUPS;

const twoSteps: Variant = {
	describe:
		'First call: intent and groups of actions; second call: only the actions of those groups',
	async read(model, text, today, signal) {
		const route = await model.complete({
			signal,
			system: [
				HEAD,
				INTENT,
				`groups: which kinds of change the text holds, [] unless intent is change.
- gifts: given, received, wished for, bought, or an idea to drop
- tasks: something to do, or an outing to come or done
- facts: a lasting fact, a birthday or yearly day, school, phone, mail, address, job
- people: a name changed, someone new, died, to archive, delete or merge
- links: how two people are related, a club or group, a tag`,
				RULES
			].join('\n\n'),
			user: fencedText(text),
			schema: {
				type: 'object',
				properties: {
					intent: { type: 'string', enum: ['moment', 'question', 'change'] },
					groups: { type: 'array', items: { type: 'string', enum: Object.keys(GROUPS) } }
				},
				required: ['intent', 'groups'],
				additionalProperties: false
			}
		});
		const read = isRecord(route) ? route : {};
		const groups = (Array.isArray(read.groups) ? read.groups : []).filter(
			(g): g is Group => typeof g === 'string' && g in GROUPS
		);
		if (read.intent !== 'change' || groups.length === 0)
			return { intent: typeof read.intent === 'string' ? read.intent : null, changes: [] };
		const words = (Object.keys(GROUPS) as Group[])
			.filter((g) => groups.includes(g))
			.flatMap((g) => [...GROUPS[g]]);
		const answer = await model.complete({
			signal,
			system: system(words, false),
			user: fencedText(text),
			schema: answerSchema(words)
		});
		return readingOf(answer, text, today, signal);
	}
};

export const VARIANTS: Record<string, Variant> = {
	product,
	'two-steps': twoSteps,
	json: json({
		describe: 'One structured answer, all actions, names and times as written',
		examples: false
	}),
	'json-examples': json({ describe: 'json with seven German examples', examples: true }),
	'json-intent-first': intentFirst,
	'json-people': json({
		describe: 'json-examples with the names the text may mean in the prompt',
		examples: true,
		people: true
	}),
	'json-model-dates': modelDates,
	'json-thinking': json({
		describe: 'json-examples with thinking on (low)',
		examples: true,
		reasoning: 'low'
	}),
	'json-cold': json({
		describe: 'json-examples with a changing first line, so nothing is cached',
		examples: true,
		bust: true
	})
};
