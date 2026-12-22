// The assistant: *Sort it out* and *Ask* in the composer (docs/dev/02 §2.28).

export const assistant = {
	// The model could not be asked: off, unloaded or too slow; the text stays.
	'assistant.error.unreachable': 'The assistant isn’t reachable right now.',
	// It was asked but did not answer within the server's timeout.
	'assistant.error.timedOut': 'The assistant took too long to answer.',
	// It answered, but nothing that reads as suggestions.
	'assistant.error.unreadable': 'The assistant’s answer couldn’t be read. Try again.',
	'assistant.error.tooLong': 'Stella can sort at most 4,000 characters. Shorten the text.',
	'assistant.error.failed': 'Sorting it out didn’t work. Try again.',
	// The button beside Save, and while the model reads.
	'assistant.sortItOut': 'Sort it out',
	'assistant.sorting': 'Sorting it out…',
	// The status line under the field while the model reads, and what to do when it failed.
	'assistant.wait.reading': 'The assistant is reading your text.',
	'assistant.wait.slow': (p: { seconds: number }) =>
		`Still reading · ${p.seconds} s. A local model can take up to a minute.`,
	'assistant.wait.cancel': 'Cancel sorting it out',
	'assistant.retry': 'Try again',
	'assistant.saveWithout': 'Save without suggestions',
	'assistant.needsConnection': 'Needs a connection',
	// The list under the field; on a phone, the sheet's second step and the way back.
	'assistant.suggestions': 'Suggestions',
	'assistant.suggestionsCount': (p: { count: number }) => `Suggestions (${p.count})`,
	'assistant.backToText': 'Text',
	'assistant.tickAll': 'Tick all',
	'assistant.takeAll': 'Take all',
	'assistant.saveItems': (p: { count: number }) =>
		p.count === 1 ? 'Save 1 item' : `Save ${p.count} items`,
	'assistant.filed': (p: { count: number }) =>
		p.count === 1 ? '1 item saved' : `${p.count} items saved`,
	'assistant.stale': 'The text changed',
	'assistant.sortAgain': 'Sort it out again',
	'assistant.nothing': 'Nothing to sort out beside the moment.',
	'assistant.unread': (p: { count: number }) =>
		p.count === 1 ? '1 suggestion couldn’t be read.' : `${p.count} suggestions couldn’t be read.`,
	// What each row becomes.
	'assistant.kind.moment': 'Moment',
	'assistant.kind.note': 'Fact',
	'assistant.kind.gift': 'Gift idea',
	'assistant.kind.giftGiven': 'Gift',
	'assistant.kind.todo': 'To-do',
	'assistant.kind.date': 'Date',
	'assistant.kind.plan': 'Outing idea',
	'assistant.kind.birthday': 'Birthday',
	'assistant.kind.school': 'School',
	'assistant.keepMoment': 'Save the moment',
	// A birthday from an age alone, and the value a person fact replaces.
	'assistant.bornIn': (p: { year: string }) => `born in ${p.year}`,
	'assistant.replaces': (p: { previous: string }) => `was: ${p.previous}`,
	'assistant.due': (p: { day: string }) => `due ${p.day}`,
	// A given gift's day: the year chips and the field behind the calendar button.
	'assistant.day': 'Date',
	'assistant.year': 'Year',
	'assistant.pickDay': 'Pick another date',
	'assistant.rowText': 'Text of the suggestion',
	'assistant.keep': (p: { text: string }) => `Save: ${p.text}`,
	// A name the model could not place, or one that fits several people.
	'assistant.whoIs': (p: { name: string }) => `Who is ${p.name}?`,
	// The same for who gives a gift; nobody offered means the gift names no giver.
	'assistant.whoGives': (p: { name: string }) => `Who gives it: who is ${p.name}?`,
	'assistant.noneOfThese': 'None of these',
	'assistant.pickFirst': 'Pick who is meant first',
	'assistant.findPerson': 'Find someone',
	'assistant.findOther': 'Find someone else',
	// A name with a typing slip Stella put right.
	'assistant.youWrote': (p: { name: string }) => `You wrote “${p.name}”`,
	'assistant.noMatch': 'Nobody by that name',
	'assistant.onRecord': 'Already on record – nothing to add.',
	// The composer's two modes: write a moment, or ask about the records (§2.28.8).
	'assistant.mode.label': 'What to do',
	'assistant.mode.moment': 'Moment',
	'assistant.mode.ask': 'Ask',
	'assistant.ask.label': 'Your question',
	'assistant.ask.placeholder': 'Ask about the people you know…',
	'assistant.ask.hint': 'Stella looks it up in your records and keeps nothing.',
	'assistant.ask.submit': 'Ask',
	'assistant.ask.reading': 'Looking it up…',
	'assistant.ask.needsConnection': 'Asking needs a connection',
	'assistant.ask.failed': 'Asking didn’t work. Try again.',
	'assistant.ask.answer': 'Answer',
	'assistant.ask.sources': 'From your records',
	'assistant.ask.close': 'Close the answer',
	// What was looked up, as one line under the answer.
	'assistant.ask.lookedUp': (p: { what: string }) => `Looked up: ${p.what}`,
	'assistant.ask.lookedUpNothing': 'Answered without looking anything up.',
	'assistant.ask.lookup.upcoming': (p: { days: number }) =>
		p.days === 1 ? 'the next day' : `the next ${p.days} days`,
	'assistant.ask.lookup.search': (p: { words: string }) => `“${p.words}”`,
	// A date source with no words of its own is named by its kind.
	'assistant.ask.occasion.birthday': 'Birthday',
	'assistant.ask.occasion.anniversary': 'Anniversary',
	'assistant.ask.occasion.custom': 'A date',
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
	'assistant.settings.timeout': 'Timeout',
	'assistant.settings.seconds': (p: { seconds: number }) => `${p.seconds} s`,
	'assistant.settings.providerDefault': 'the provider’s default',
	'assistant.settings.configured': 'Set in the server’s configuration, not here.'
};

export type AssistantMessages = typeof assistant;
