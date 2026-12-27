import type { AssistantOwnMessages } from '../en/assistant-own';

/** German for `messages/en/assistant-own.ts`. */
export const assistantOwn: AssistantOwnMessages = {
	'assistant.kind.momentChange': 'Moment ändern',
	'assistant.kind.momentRemove': 'Moment entfernen',
	'assistant.kind.noteChange': 'Notiz ändern',
	'assistant.kind.describe': 'Beschreibung eintragen',
	'assistant.kind.describeChange': 'Beschreibung ändern',
	'assistant.kind.gender': 'Geschlecht eintragen',
	'assistant.kind.genderChange': 'Geschlecht ändern',
	'assistant.kind.circleCreate': 'Kreis anlegen',
	'assistant.kind.circleRename': 'Kreis umbenennen',
	'assistant.kind.circleRole': 'Rolle in einem Kreis eintragen',
	'assistant.kind.circleRoleChange': 'Rolle in einem Kreis ändern',
	'assistant.field.role': 'Rolle',
	'assistant.needsCircle': 'Lege zuerst den Kreis an.',
	'assistant.notInCircle': 'Ist nicht in diesem Kreis, also gibt es keine Rolle zu setzen.',
	'assistant.createCircle': 'Anlegen',
	'assistant.field.text': 'Text',
	'assistant.field.description': 'Beschreibung',
	'assistant.field.gender': 'Geschlecht',
	'assistant.notMine': 'Nur wer das geschrieben hat, kann es ändern oder entfernen.',
	'assistant.reword': 'Stella erkennt nicht, was daran zu ändern ist. Korrigiere den Text hier.',
	'assistant.openMoment': 'Moment öffnen',
	'assistant.noRecord.moment': (p) =>
		`Stella findet bei ${p.name} in den letzten 60 Tagen keinen Moment „${p.text}“ von dir`,
	'assistant.noRecord.momentOn': (p) => `Stella findet bei ${p.name} keinen Moment vom ${p.on}`
};
