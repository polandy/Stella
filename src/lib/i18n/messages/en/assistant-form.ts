// The household's form for a description while it has saved none (docs/dev/02 §2.28.17).
export const assistantForm = {
	'assistant.form.default':
		'Rewrite the description in English.\n' +
		'Start with the kind of article, for example card game, picture book or building set. With « · » add only what the text names: the age (as in “ages 7 and up”), the number of players, the playing time. What the text does not name you do not mention at all.\n' +
		'Then two or three short sentences: what it is about and what is inside. Whom it suits you write only if the text says so.\n' +
		'Plain, without advertising language and without exclamation marks.'
};

export type AssistantFormMessages = typeof assistantForm;
