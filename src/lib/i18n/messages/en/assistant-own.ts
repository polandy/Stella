// What a sentence puts right on a member's own moments and notes, on a person's description and gender, and on circles (docs/dev/02 §2.28.16).

export const assistantOwn = {
	'assistant.kind.momentChange': 'Change a moment',
	'assistant.kind.momentRemove': 'Remove a moment',
	'assistant.kind.noteChange': 'Change a note',
	'assistant.kind.describe': 'Add a description',
	'assistant.kind.describeChange': 'Change the description',
	'assistant.kind.gender': 'Set the gender',
	'assistant.kind.genderChange': 'Change the gender',
	'assistant.kind.circleCreate': 'Create a circle',
	'assistant.kind.circleRename': 'Rename a circle',
	'assistant.kind.circleRole': 'Set a role in a circle',
	'assistant.kind.circleRoleChange': 'Change a role in a circle',
	'assistant.field.role': 'Role',
	'assistant.needsCircle': 'Create the circle first.',
	'assistant.notInCircle': 'Not in this circle, so there is no role to set.',
	'assistant.createCircle': 'Create it',
	'assistant.field.text': 'Text',
	'assistant.field.description': 'Description',
	'assistant.field.gender': 'Gender',
	'assistant.notMine': 'Only the person who wrote it can change or remove it.',
	// The words to change are not in the text on record.
	'assistant.reword': 'Stella can’t tell what to change in it. Correct the text here.',
	'assistant.openMoment': 'Open the moment',
	'assistant.noRecord.moment': (p: { text: string; name: string }) =>
		`Stella finds no moment “${p.text}” of yours with ${p.name} in the last 60 days`,
	'assistant.noRecord.momentOn': (p: { on: string; name: string }) =>
		`Stella finds no moment with ${p.name} on ${p.on}`
};

/** The key set every translation of this area has to provide. */
export type AssistantOwnMessages = typeof assistantOwn;
