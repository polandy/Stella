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

/** Lookups that only read, as the member: the MCP endpoint's whole surface. */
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
	tool(`${PROPOSE_PREFIX}gift`, 'A gift wish, or a gift the member gives or gave.', {
		...personFields,
		text: { type: 'string', description: "The gift's title alone." },
		given: { type: 'boolean' },
		day: { ...nullableString, description: 'YYYY-MM-DD it was given on.' },
		occasion: { type: ['string', 'null'], enum: [...GIFT_OCCASION_PRESETS, null] }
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

const READ_NAMES: readonly string[] = READ_TOOLS.map((t) => t.name);

/** Whether a call only reads, so its result goes back to the model. */
export const isReadTool = (name: string): boolean => READ_NAMES.includes(name);
