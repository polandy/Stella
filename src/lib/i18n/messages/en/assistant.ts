/* The assistant: *Sort it out* in the composer (docs/dev/02 §2.28). */

export const assistant = {
	// The model could not be asked: off, unloaded or too slow; the text stays.
	'assistant.error.unreachable': 'The assistant isn’t reachable right now.',
	// It answered, but nothing that reads as suggestions.
	'assistant.error.unreadable': 'The assistant’s answer couldn’t be read. Try again.',
	'assistant.error.failed': 'Sorting it out didn’t work. Try again.',
	// The button beside Save, and while the model reads.
	'assistant.sortItOut': 'Sort it out',
	'assistant.reading': 'Reading…',
	'assistant.needsConnection': 'Needs a connection',
	// The list under the field; on a phone, the sheet's second step and the way back.
	'assistant.suggestions': 'Suggestions',
	'assistant.suggestionsCount': (p: { count: number }) => `Suggestions (${p.count})`,
	'assistant.backToText': 'Text',
	'assistant.tickAll': 'Tick all',
	'assistant.takeAll': 'Take all',
	'assistant.saveItems': (p: { count: number }) =>
		p.count === 1 ? 'Save 1 item' : `Save ${p.count} items`,
	'assistant.stale': 'The text changed',
	'assistant.sortAgain': 'Sort it out again',
	'assistant.nothing': 'Nothing to sort out beside the moment.',
	'assistant.unread': (p: { count: number }) =>
		p.count === 1 ? '1 suggestion couldn’t be read.' : `${p.count} suggestions couldn’t be read.`,
	// What each row becomes.
	'assistant.kind.moment': 'Moment',
	'assistant.kind.note': 'Fact',
	'assistant.kind.gift': 'Gift idea',
	'assistant.kind.todo': 'To-do',
	'assistant.kind.date': 'Date',
	'assistant.kind.plan': 'Outing idea',
	'assistant.momentAlways': 'Always saved',
	'assistant.due': (p: { day: string }) => `due ${p.day}`,
	'assistant.rowText': 'Text of the suggestion',
	'assistant.keep': (p: { text: string }) => `Save: ${p.text}`,
	// A name the model could not place, or one that fits several people.
	'assistant.whoIs': (p: { name: string }) => `Who is ${p.name}?`,
	'assistant.pickFirst': 'Pick who is meant first',
	'assistant.findPerson': 'Find someone',
	'assistant.noMatch': 'Nobody by that name',
	// Settings: what the operator configured, the key masked (§2.28.7).
	'assistant.settings.heading': 'Assistant',
	'assistant.settings.demo':
		'The demo’s scripted stand-in: it sorts by fixed rules, without a language model.',
	'assistant.settings.address': 'Address',
	'assistant.settings.model': 'Model',
	'assistant.settings.key': 'API key',
	'assistant.settings.noKey': 'none',
	'assistant.settings.temperature': 'Temperature',
	'assistant.settings.reasoningEffort': 'Reasoning effort',
	'assistant.settings.providerDefault': 'the provider’s default',
	'assistant.settings.configured': 'Set in the server’s configuration, not here.'
};

export type AssistantMessages = typeof assistant;
