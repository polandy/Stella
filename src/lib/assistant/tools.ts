import { GIFT_OCCASION_PRESETS } from '../gifts/gifts';

// The assistant's one tool vocabulary (docs/dev/02 §2.28.10), shared by *Sort it out* and the MCP endpoint.

/** A tool as a model or an MCP client sees it: OpenAI's function shape, whose `parameters` is MCP's `inputSchema`. */
export interface ToolDefinition {
	name: string;
	description: string;
	parameters: object;
}

/** One call a model made, its arguments parsed and still unchecked. */
export interface ToolCall {
	id: string;
	name: string;
	arguments: unknown;
}

const nullableString = { type: ['string', 'null'] } as const;
const nullableInteger = { type: ['integer', 'null'] } as const;
const personFields = {
	name: { type: 'string', description: 'The name the moment uses for the person.' },
	ref: { ...nullableString, description: 'The ref from the people list when sure, else null.' }
} as const;

function tool(
	name: string,
	description: string,
	properties: Record<string, object>
): ToolDefinition {
	return {
		name,
		description,
		parameters: {
			type: 'object',
			properties,
			required: Object.keys(properties),
			additionalProperties: false
		}
	};
}

/** Lookups that only read, as the member: all a read-only MCP token sees. */
export const READ_TOOLS = [
	tool('person', 'Everything recorded about one person, by name.', {
		name: { type: 'string' }
	}),
	tool('upcoming', 'Birthdays and other dates in the next days.', {
		days: { type: 'integer', minimum: 1 }
	}),
	tool('search', 'Records holding these words.', { words: { type: 'string' } })
] as const satisfies readonly ToolDefinition[];

/** The name a propose tool carries before the item kind it proposes. */
export const PROPOSE_PREFIX = 'propose_';
/** The tool that names everyone the moment is about, items or not. */
export const MOMENT_PEOPLE_TOOL = 'moment_people';

/** Tools that only suggest: each call becomes one row of the review, written only once ticked. */
export const PROPOSE_TOOLS = [
	tool(MOMENT_PEOPLE_TOOL, 'Everyone the moment is about, including those without items.', {
		people: {
			type: 'array',
			items: {
				type: 'object',
				properties: personFields,
				required: ['name', 'ref'],
				additionalProperties: false
			}
		}
	}),
	tool(`${PROPOSE_PREFIX}note`, 'A lasting fact about a person: moving, a new job, an allergy.', {
		...personFields,
		text: { type: 'string' }
	}),
	tool(`${PROPOSE_PREFIX}gift`, 'A gift wish, or a gift given or received.', {
		name: {
			type: 'string',
			description: 'The name the moment uses for the one who gets the gift.'
		},
		ref: personFields.ref,
		text: { type: 'string', description: "The gift's title alone." },
		given: { type: 'boolean' },
		when: {
			...nullableString,
			description:
				'The words of time as the moment says them, e.g. "yesterday", "zu Weihnachten", "Easter 2023"; null if none.'
		},
		occasion: {
			...nullableString,
			description: `What it is given for: ${GIFT_OCCASION_PRESETS.join(', ')}; null if the moment does not say.`
		},
		from: {
			type: ['object', 'null'],
			description:
				'Who gives it, when a person other than the member does; null when the member gives it or nobody is said.',
			properties: personFields,
			required: ['name', 'ref'],
			additionalProperties: false
		}
	}),
	tool(`${PROPOSE_PREFIX}todo`, 'Something the member means to do for or about a person.', {
		...personFields,
		text: { type: 'string' },
		day: { ...nullableString, description: 'YYYY-MM-DD it is due.' }
	}),
	tool(`${PROPOSE_PREFIX}date`, 'A yearly day of a person other than the birthday.', {
		...personFields,
		text: { type: 'string', description: "The date's label." },
		day: { type: 'string', description: '--MM-DD, or YYYY-MM-DD when the year it began is said.' },
		dateKind: { type: 'string', enum: ['anniversary', 'custom'] }
	}),
	tool(`${PROPOSE_PREFIX}plan`, 'An outing or visit still to do together.', {
		...personFields,
		text: { type: 'string' },
		day: { ...nullableString, description: 'YYYY-MM-DD if a day is said.' },
		month: { ...nullableString, description: 'YYYY-MM if only a month is said.' }
	}),
	tool(`${PROPOSE_PREFIX}birthday`, "A person's birthday or age.", {
		...personFields,
		day: {
			...nullableString,
			description:
				'--MM-DD, or YYYY-MM-DD when the birth year is said; null if only the age is said.'
		},
		age: { ...nullableInteger, description: 'The age the moment says the person is now.' }
	}),
	tool(`${PROPOSE_PREFIX}school`, 'The kindergarten or school stage a child is in now.', {
		...personFields,
		text: { type: 'string', description: 'The stage in the moment\'s words, e.g. "2. Klasse".' }
	})
] as const satisfies readonly ToolDefinition[];

/** The person a write tool writes on: the `personId` a read tool hands back with each record. */
const personId = {
	type: 'string',
	description: 'The personId a read tool gave for the person.'
} as const;
const isoDay = (what: string) => ({ ...nullableString, description: `YYYY-MM-DD ${what}.` });

/** Tools that write as the member, each through the command the page uses (§2.28.10): the MCP endpoint offers them to a token that may write. */
export const WRITE_TOOLS = [
	tool('add_moment', "A moment in the person's story, as the home composer saves it.", {
		personId,
		text: { type: 'string' },
		day: isoDay('the moment is about; null for today')
	}),
	tool('add_note', 'A lasting fact about the person.', { personId, text: { type: 'string' } }),
	tool('add_gift', 'A gift wish for the person, or a gift already given to them.', {
		personId,
		title: { type: 'string', description: "The gift's title alone." },
		given: { type: 'boolean' },
		day: isoDay('it is given on, a coming day too; null for today or for a wish'),
		occasion: { type: ['string', 'null'], enum: [...GIFT_OCCASION_PRESETS, null] },
		from: {
			...nullableString,
			description:
				'The personId of who gives it, when a person other than the member does; null when the member does.'
		},
		coGivers: {
			type: 'array',
			items: { type: 'string' },
			description: 'The personIds of those giving it together with the giver; [] for none.'
		}
	}),
	tool('add_todo', 'Something to do for or about the person.', {
		personId,
		text: { type: 'string' },
		day: isoDay('it is due; null for none')
	}),
	tool('add_date', 'A yearly day of the person other than the birthday.', {
		personId,
		text: {
			...nullableString,
			description: "The date's label; null for an anniversary, required for a custom date."
		},
		day: { type: 'string', description: '--MM-DD, or YYYY-MM-DD when the year it began is known.' },
		dateKind: { type: 'string', enum: ['anniversary', 'custom'] }
	}),
	tool('add_plan', 'An outing or visit still to do together with the person.', {
		personId,
		text: { type: 'string' },
		day: isoDay('it is meant for; null for none'),
		month: { ...nullableString, description: 'YYYY-MM when only a month is meant; null for none.' }
	}),
	tool(
		'set_birthday',
		"The person's birthday, or their age when the day is unknown; replaces the one on record.",
		{
			personId,
			day: {
				...nullableString,
				description: '--MM-DD, or YYYY-MM-DD when the year is known; null if only the age is.'
			},
			age: {
				...nullableInteger,
				description: 'Their age now, when the day or its year is unknown.'
			}
		}
	),
	tool(
		'set_school',
		'The kindergarten or school stage a child is in now; replaces the one on record.',
		{
			personId,
			text: { type: 'string', description: 'The stage, e.g. "2. Klasse".' }
		}
	),
	tool('mark_gift_given', 'A gift idea on record, now given.', {
		personId,
		giftId: { type: 'string', description: 'The id a read tool gave for the gift.' },
		day: isoDay('it is given on, a coming day too; null for today'),
		occasion: { type: ['string', 'null'], enum: [...GIFT_OCCASION_PRESETS, null] }
	}),
	tool('mark_gift_bought', 'A gift idea on record, now bought and waiting to be given.', {
		personId,
		giftId: { type: 'string', description: 'The id a read tool gave for the gift.' },
		place: {
			...nullableString,
			description: 'Where it is kept until given; null for nowhere said.'
		},
		value: {
			...nullableInteger,
			minimum: 0,
			description:
				"What it cost, in whole units of the household's currency; null keeps the idea's."
		}
	}),
	tool('tick_todo', 'A to-do on record, now done.', {
		personId,
		todoId: { type: 'string', description: 'The id a read tool gave for the to-do.' }
	})
] as const satisfies readonly ToolDefinition[];

/** What a tool answers when its arguments do not fit its parameters. */
export const ARGUMENTS_NOT_FITTING = 'The arguments do not fit the tool.';

const READ_NAMES: readonly string[] = READ_TOOLS.map((t) => t.name);
const WRITE_NAMES: readonly string[] = WRITE_TOOLS.map((t) => t.name);

/** Whether a call writes, so only a token that may write may make it. */
export const isWriteTool = (name: string): boolean => WRITE_NAMES.includes(name);

/** Whether a call only reads, so its result goes back to the model. */
export const isReadTool = (name: string): boolean => READ_NAMES.includes(name);
