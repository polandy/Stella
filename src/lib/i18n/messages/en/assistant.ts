/* The assistant: *Sort it out* in the composer (docs/dev/02 §2.28). */

export const assistant = {
	// The model could not be asked: off, unloaded or too slow; the text stays.
	'assistant.error.unreachable': 'The assistant isn’t reachable right now.',
	// It answered, but nothing that reads as suggestions.
	'assistant.error.unreadable': 'The assistant’s answer couldn’t be read. Try again.'
};

export type AssistantMessages = typeof assistant;
