import type { AssistantMessages } from '../en/assistant';

/** German for `messages/en/assistant.ts`. */
export const assistant: AssistantMessages = {
	'assistant.error.unreachable': 'Der Assistent ist gerade nicht erreichbar.',
	'assistant.error.unreadable': 'Die Antwort des Assistenten war nicht lesbar. Nochmals versuchen.',
	'assistant.error.failed': 'Einsortieren hat nicht geklappt. Nochmals versuchen.',
	'assistant.sortItOut': 'Einsortieren',
	'assistant.reading': 'Liest…',
	'assistant.needsConnection': 'Braucht eine Verbindung',
	'assistant.suggestions': 'Vorschläge',
	'assistant.suggestionsCount': (p) => `Vorschläge (${p.count})`,
	'assistant.backToText': 'Text',
	'assistant.tickAll': 'Alle anhaken',
	'assistant.takeAll': 'Alle übernehmen',
	'assistant.saveItems': (p) =>
		p.count === 1 ? '1 Eintrag speichern' : `${p.count} Einträge speichern`,
	'assistant.stale': 'Der Text hat sich geändert',
	'assistant.sortAgain': 'Nochmals einsortieren',
	'assistant.nothing': 'Neben dem Moment gibt es nichts einzusortieren.',
	'assistant.unread': (p) =>
		p.count === 1 ? '1 Vorschlag war nicht lesbar.' : `${p.count} Vorschläge waren nicht lesbar.`,
	'assistant.kind.moment': 'Moment',
	'assistant.kind.note': 'Fakt',
	'assistant.kind.gift': 'Geschenkidee',
	'assistant.kind.todo': 'To-do',
	'assistant.kind.date': 'Datum',
	'assistant.kind.plan': 'Ausflugsidee',
	'assistant.momentAlways': 'Wird immer gespeichert',
	'assistant.due': (p) => `fällig ${p.day}`,
	'assistant.rowText': 'Text des Vorschlags',
	'assistant.keep': (p) => `Speichern: ${p.text}`,
	'assistant.whoIs': (p) => `Wer ist ${p.name}?`,
	'assistant.pickFirst': 'Zuerst wählen, wer gemeint ist',
	'assistant.findPerson': 'Person suchen',
	'assistant.noMatch': 'Niemand mit diesem Namen',
	'assistant.settings.heading': 'Assistent',
	'assistant.settings.demo':
		'Der vorgegebene Platzhalter der Demo: Er sortiert nach festen Regeln, ohne Sprachmodell.',
	'assistant.settings.address': 'Adresse',
	'assistant.settings.model': 'Modell',
	'assistant.settings.key': 'API-Schlüssel',
	'assistant.settings.noKey': 'keiner',
	'assistant.settings.temperature': 'Temperatur',
	'assistant.settings.reasoningEffort': 'Denkaufwand',
	'assistant.settings.providerDefault': 'Vorgabe des Anbieters',
	'assistant.settings.configured': 'Wird in der Konfiguration des Servers festgelegt, nicht hier.'
};
