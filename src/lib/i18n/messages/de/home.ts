import type { HomeMessages } from '../en/home';

import { genitive } from '../../genitive';

/** German for `messages/en/home.ts`. */
export const home: HomeMessages = {
	'home.title': 'Start · Stella',
	'home.heading': 'Was ist passiert?',
	'home.intro': 'Schreib auf, was war – der ganze Haushalt sieht es, außer du hältst es privat.',
	'home.momentSaved': 'Moment gespeichert',
	'home.momentSaved.show': 'Zeigen',
	'home.momentChanged': 'Änderungen gespeichert',
	'home.momentKept': 'Auf diesem Gerät behalten. Er wird gesendet, sobald du wieder online bist.',
	'home.you': 'Du',
	'home.atAGlance': 'Auf einen Blick',
	'home.comingUp': 'Kommt bald',
	'home.thisWeek': 'Diese Woche',
	'home.everythingAhead': 'Alles, was ansteht',
	'home.nothingDue': 'Diese Woche steht nichts an',
	'home.christmas': (p) => `Weihnachten · ${p.when}`,
	'home.occasion.noIdeas': 'Noch keine Geschenkideen',
	'home.occasion.ready': (p) =>
		`${p.ready} von ${p.people} ${p.people === 1 ? 'Geschenk' : 'Geschenken'} bereit`,
	'home.occasion.readyToBuy': (p) =>
		`${p.ready} von ${p.people} ${p.people === 1 ? 'Geschenk' : 'Geschenken'} bereit · ${p.count} noch zu besorgen`,
	'home.occasion.chipToBuy': (p) => `${p.count} zu besorgen`,
	'home.occasion.chipReady': 'Bereit',
	'home.nextUp': (p: { what: string; when: string }) => `Als Nächstes: ${p.what}, ${p.when}`,
	'home.giftIdeasNothingBought': (p: { count: number }) =>
		p.count === 1 ? '1 Idee, nichts besorgt' : `${p.count} Ideen, nichts besorgt`,
	'home.giftNothingYet': 'Noch nichts',
	'home.noGift': 'Kein Geschenk',
	'home.writeMoment': 'Moment festhalten',
	'home.muteDate': 'Nicht mehr anzeigen',
	'home.muteDateFor': (p) => `${p.name} ${p.occasion} nie mehr auf der Startseite zeigen`,
	'home.dateMuted': (p) => `Nicht mehr angezeigt: ${p.name}`,
	'home.giftIdeas': (p) => (p.count === 1 ? '1 Idee' : `${p.count} Ideen`),
	'home.giftIdeasFor': (p) =>
		p.count === 1 ? `1 Geschenkidee für ${p.name}` : `${p.count} Geschenkideen für ${p.name}`,
	'home.ready': (p) => `Bereit: ${p.titles}`,
	'home.plan': 'Vorhaben',
	'home.planWith': (p) => `Vorhaben mit ${p.name}`,
	'home.planInMonth': (p) => `im ${p.month}`,
	'home.planBooked': (p) => `fest: ${p.titles}`,
	'home.planIdeas': (p) => (p.count === 1 ? '1 Idee zusammen' : `${p.count} Ideen zusammen`),
	'home.planIdeasFor': (p) =>
		p.count === 1
			? `1 Unternehmungsidee mit ${p.name}`
			: `${p.count} Unternehmungsideen mit ${p.name}`,
	'home.planAsk': 'Gemacht? Noch aktuell?',
	'home.planAsk.group': (p) => `Habt ihr „${p.title}“ gemacht?`,
	'home.planAsk.done': 'Gemacht',
	'home.planAsk.nextYear': 'Nächstes Jahr',
	'home.planAsk.undated': 'Ohne Datum behalten',
	'home.planAsk.remove': 'Löschen',
	'home.showAll': (p) => `Alle ${p.count} anzeigen`,
	'home.outbox.label': 'Noch nicht gesendet',
	'home.outbox.notSent': 'Noch nicht gesendet',
	'home.outbox.editing': 'Wird bearbeitet',
	'home.outbox.sending': 'Wird gesendet…',
	'home.outbox.couldNotSend': 'Konnte nicht gesendet werden',
	'home.outbox.stuck': 'Hängt fest',
	'home.outbox.stuckEditable':
		'Stella konnte das auch nach mehreren Versuchen nicht speichern. Bearbeite es, um es neu zu senden, oder verwirf es.',
	'home.outbox.stuckDiscardOnly':
		'Stella konnte das auch nach mehreren Versuchen nicht speichern. Verwirf es und lege es neu an.',
	'home.outbox.stuckPhotos':
		'Stella konnte die Fotos auch nach mehreren Versuchen nicht speichern; der Rest ist gespeichert. Verwirf sie hier und füge sie neu hinzu.',
	'home.outbox.callChangeLost':
		'Deine Änderung wurde nicht gespeichert: Der Eintrag war nicht mehr zum Bearbeiten offen und geht so an Stella, wie er war. Dein Text steht noch hier. Halte ihn als neuen Eintrag fest oder brich ab.',
	'home.outbox.noteChangeLost':
		'Deine Änderung wurde nicht gespeichert: Die Notiz war nicht mehr zum Bearbeiten offen und geht so an Stella, wie sie war. Dein Text steht noch hier. Füge ihn als neue Notiz hinzu oder brich ab.',
	'home.outbox.edit': 'Bearbeiten',
	'home.outbox.discard': 'Verwerfen',
	'home.outbox.discardQuestion': 'Nur dieses Gerät hat eine Kopie.',
	'home.outbox.discardConfirm': 'Endgültig verwerfen',
	'home.outbox.discardTooLate':
		'Das wird gerade gesendet und kann hier nicht mehr verworfen werden.',
	'home.outbox.discardGone':
		'Das liegt nicht mehr auf diesem Gerät. Vielleicht wurde es schon gesendet.',
	'home.outbox.photosWaiting': 'Fotos noch nicht gesendet',
	'home.outbox.sendingPhotos': 'Fotos werden gesendet…',
	'home.outbox.photoRefused': 'Ein Foto konnte nicht gesendet werden',
	'home.outbox.photoTooLarge':
		'Zu groß für diesen Stella-Server. Wer ihn betreibt, kann BODY_SIZE_LIMIT erhöhen.',
	'home.outbox.earlierVersion':
		'Stella hatte das schon von vor deiner Änderung. Bearbeiten und speichern ersetzt es durch deine Änderung, Verwerfen lässt es dabei.',
	'home.outbox.photoCount': (p: { count: number }) =>
		p.count === 1 ? '1 Foto' : `${p.count} Fotos`,
	'home.outbox.noteOn': (p: { name: string }) => `· Notiz zu ${p.name}`,
	'home.outbox.discardNamed': (p: { name: string }) => `„${p.name}“ verwerfen`,
	'home.outbox.tagOn': (p: { name: string }) => `· Schlagwort für ${p.name}`,
	'home.outbox.circleFor': (p: { name: string }) => `· Kreis für ${p.name}`,
	'home.outbox.link': '· Beziehung',
	'home.outbox.newPerson': '· neue Person',
	'home.outbox.journalOf': (p: { name: string }) => `· Tagebuch von ${p.name}`,
	'home.outbox.contactFor': (p: { name: string }) => `· Kontaktdaten für ${p.name}`,
	'home.outbox.dateFor': (p: { name: string }) => `· Datum für ${p.name}`,
	'home.outbox.photosOf': (p: { name: string }) => `· Fotos von ${p.name}`,
	'home.outbox.photosFor': (p: { name: string }) => `· Fotos für ${p.name}`,
	'home.outbox.giftFor': (p: { name: string }) => `· Geschenk für ${p.name}`,
	'home.outbox.stock': '· in den Geschenkvorrat',
	'home.outbox.todoFor': (p: { name: string }) => `· Todo für ${p.name}`,
	'home.outbox.todoDone': '· als erledigt abgehakt',
	'home.outbox.planFor': (p) => `· Unternehmung mit ${p.name}`,
	'home.outbox.planDone': '· Unternehmung gemacht',
	'home.outbox.planBooked': '· Unternehmung fest',
	'home.welcome.label': 'Erste Schritte',
	'home.welcome.title': 'Willkommen bei Stella',
	'home.welcome.intro':
		'Stella merkt sich die Menschen in deinem Leben, was mit ihnen geschieht und wie sie verbunden sind. Drei Wege zum Anfangen:',
	'home.welcome.self.title': 'Fang bei dir an',
	'home.welcome.self.hint':
		'Lege deinen eigenen Eintrag an. Die Karte öffnet sich bei dir, und alle, die du hinzufügst, lassen sich mit dir verknüpfen.',
	'home.welcome.import.title': 'Du kommst von Monica?',
	'home.welcome.import.hint':
		'Hol deine Menschen, Notizen und Beziehungen in einem Schritt herüber.',
	'home.welcome.add.title': 'Jemanden hinzufügen',
	'home.welcome.add.hint': 'Ein Name genügt; alles andere kann später kommen.',
	'home.welcome.done': 'Erledigt',
	'home.empty.title': 'Noch nichts geschrieben',
	'home.empty.hint':
		'Schreib oben den ersten Moment und erwähne jemanden mit @ – mehr braucht es nicht.',
	'home.link.question': (p) => `${p.a} und ${p.b} verknüpfen?`,
	'home.link.hint': 'Sie kommen in diesem Moment zusammen vor. Wähle, wie sie zueinander stehen.',
	'home.link.confirm': 'Verknüpfen',
	'home.link.notNow': 'Jetzt nicht',
	'home.stream.more': 'Ältere zeigen',
	'home.stream.loading': 'Ältere Einträge werden geladen …',
	'home.stream.end': 'Das ist alles',
	'home.entryForDay': (p) => `für ${p.day}`,
	'home.stream.openMoment': 'Diesen Moment öffnen',
	'home.stream.wroteIn': (p) =>
		`${p.actor} ${p.self ? 'schriebst' : 'schrieb'} im Tagebuch von ${p.owner}`,
	'home.stream.wroteAbout': (p) => `${p.actor} ${p.self ? 'schriebst' : 'schrieb'} über ${p.names}`,
	'home.stream.added': (p) => `${p.actor} ${p.self ? 'legtest' : 'legte'} ${p.person} an`,
	'home.stream.newPerson': 'Neue Person',
	'home.stream.logged': (p) =>
		`${p.actor} ${p.self ? 'hieltest' : 'hielt'} ${p.kind} mit ${p.person} fest`,
	'home.stream.lastNames': (p) =>
		`${p.actor} ${p.self ? 'gabst' : 'gab'} ${
			p.count === 1 ? '1 Person' : `${p.count} Personen`
		} den Nachnamen ${p.name}`,
	'home.stream.renamed': (p) =>
		`${p.actor} ${p.self ? 'benanntest' : 'benannte'} ${p.from} in ${p.to} um`,
	'home.stream.nameEdited': (p) =>
		`${p.actor} ${p.self ? 'bearbeitetest' : 'bearbeitete'} den Namen von ${p.person}`,
	'home.stream.memberRemoved': (p) =>
		`${p.actor} ${p.self ? 'entferntest' : 'entfernte'} ${p.name} aus dem Haushalt`,
	'home.stream.memberRestored': (p) =>
		`${p.actor} ${p.self ? 'holtest' : 'holte'} ${p.name} in den Haushalt zurück`,
	'home.stream.circleDeleted': (p) =>
		`${p.actor} ${p.self ? 'entferntest' : 'entfernte'} den Kreis ${p.name}`,
	'home.stream.removedNote': (p) =>
		`${p.actor} ${p.self ? 'entferntest' : 'entfernte'} ${
			p.yours ? 'deine' : `${genitive(p.author)}`
		} Notiz zu ${p.person}`,
	'home.stream.removedEntry': (p) =>
		`${p.actor} ${p.self ? 'entferntest' : 'entfernte'} ${
			p.yours ? 'deinen' : genitive(p.author)
		} Tagebucheintrag zu ${p.person}`,
	'home.stream.removedTouchpoint': (p) =>
		`${p.actor} ${p.self ? 'entferntest' : 'entfernte'} ${
			p.yours ? 'deinen' : genitive(p.author)
		} Kontakt mit ${p.person}`,
	'home.stream.removedPhoto': (p) =>
		`${p.actor} ${p.self ? 'entferntest' : 'entfernte'} ${
			p.yours ? 'dein' : genitive(p.author)
		} Foto von ${p.person}`,
	'home.stream.linked': (p) =>
		`${p.actor} ${p.self ? 'verknüpftest' : 'verknüpfte'} ${p.from} → ${p.relation} ${p.to}`,
	'home.stream.relationship': 'Beziehung',
	'home.stream.linkedMany': (p) =>
		`${p.actor} ${p.self ? 'verknüpftest' : 'verknüpfte'} ${p.count} Beziehungen`,
	'home.stream.addedMany': (p) =>
		`${p.actor} ${p.self ? 'legtest' : 'legte'} ${p.count} Personen an`,
	'home.stream.showRun': 'Anzeigen',
	'home.stream.hideRun': 'Ausblenden',
	'home.stream.addedPhotoTo': (p) =>
		`${p.actor} ${p.self ? 'fügtest' : 'fügte'} ${p.circle} ${
			p.count === 1 ? 'ein Foto' : `${p.count} Fotos`
		} hinzu`,
	'home.filter.label': 'Verlauf filtern',
	'home.filter.kind': 'Was',
	'home.filter.member': 'Wer',
	'home.filter.tag': 'Schlagwörter',
	'home.filter.kind.all': 'Alles',
	'home.filter.kind.moment': 'Momente',
	'home.filter.kind.interaction': 'Anrufe & Treffen',
	'home.filter.kind.relationship': 'Beziehungen',
	'home.filter.kind.person': 'Neue Personen',
	'home.filter.kind.circlePhoto': 'Kreisfotos',
	'home.filter.kind.notice': 'Hinweise',
	'home.filter.member.all': 'Alle',
	'home.filter.empty.title': 'Hier ist nichts',
	'home.filter.empty.hint': 'Noch passt nichts im Verlauf zu diesem Filter.',
	'home.filter.clear': 'Alles zeigen',
	'home.filter.pill': 'Filter',
	'home.filter.pillLabel': (p) =>
		p.count === 0 ? 'Filter für den Verlauf' : `Filter für den Verlauf, ${p.count} aktiv`,
	'home.filter.remove': (p: { name: string }) => `Filter ${p.name} entfernen`,
	'home.filter.done': 'Fertig',
	'home.today': 'Heute',
	'home.yesterday': 'Gestern',

	'composer.saveForLater': 'Für später speichern',
	'composer.couldNotKeep': 'Dieses Gerät konnte den Moment nicht behalten. Der Text ist noch da.',
	'composer.alreadySending':
		'Dieser Moment wird gerade gesendet und kann hier nicht mehr bearbeitet werden.',
	'composer.placeholder': 'Jemanden getroffen? Schreib es hier auf und sag dann, um wen es geht',
	'composer.label': 'Was ist passiert?',
	'composer.placeholderAbout': (p) => `Was hast du mit ${p.name} erlebt?`,
	'composer.anchorGoesTo': (p) => `· landet im Tagebuch von ${p.name}`,
	'composer.mentionsSomeoneElse': '@ erwähnt weitere Personen',
	'composer.goesToJournals': (p) => `· landet in ${p.count} Tagebüchern`,
	'composer.offerNames': (p) =>
		p.names.length < 2
			? (p.names[0] ?? '')
			: `${p.names.slice(0, -1).join(', ')} & ${p.names.at(-1)}`,
	'composer.offerLiveWith': (p) => `· ${p.count === 1 ? 'wohnt' : 'wohnen'} mit ${p.name}`,
	'composer.offerTake': (p) => `${p.names} zum Moment hinzufügen`,
	'composer.privateOnly': (p) => `${p.names} nur in einem privaten Moment`,
	'composer.addSubject': 'Person',
	'composer.addSubjectLabel': 'Jemanden hinzufügen, um den es in diesem Moment geht',
	'composer.findPerson': 'Person suchen…',
	'composer.about': 'Über wen',
	'composer.aboutQuestion': 'Um wen geht es?',
	'composer.aboutType': 'Namen tippen…',
	'composer.aboutInText': 'In deinem Text:',
	'composer.aboutRecent': 'Zuletzt geöffnet',
	'composer.aboutNoMatch': 'Niemand passt.',
	'composer.aboutAddNew': 'Als neue Person anlegen',
	'composer.aboutNobody': 'noch niemand',
	'composer.suggestPerson': (p: { name: string }) => `${p.name} zum Moment hinzufügen`,
	'composer.subjects': 'Menschen in diesem Moment',
	'composer.unfitSubject': (p) =>
		`${p.name} ist nur für dich sichtbar – mach den Moment privat oder nimm ${p.name} heraus`,
	'composer.discarded': 'Moment verworfen',
	'composer.people': 'Menschen',
	'composer.tags': 'Schlagwörter',
	'composer.newTag': 'neues Schlagwort',
	'composer.newTagShort': 'neu',
	'composer.tagsLine': 'Schlagwörter',
	'composer.tagsHint': 'Mit einem #Schlagwort findest du diesen Moment später nach Thema',
	'composer.justCreated': 'gerade angelegt',
	'composer.create': (p) => `„${p.name}“ anlegen`,
	'composer.createAnother': (p) => `Weitere Person „${p.name}“ anlegen`,
	'composer.addPerson': 'Zum Moment hinzufügen',
	'composer.newPerson': 'neue Person',
	'composer.addPhotos': 'Fotos hinzufügen',
	'composer.dayToday': 'Heute',
	'composer.dayYesterday': 'Gestern',
	'composer.dayOther': 'Anderer Tag…',
	'composer.dayOf': (p) => `Tag: ${p.day}`,
	'composer.goesToJournal': (p) => `Kommt ins Tagebuch von ${p.name}`,
	'composer.goesToJournalAlso': (p) => `Kommt ins Tagebuch von ${p.name}, erwähnt ${p.count}`,
	'composer.needText': 'Schreib zuerst, was passiert ist',
	'composer.saveFailed':
		'Konnte nicht gespeichert werden. Versuche es mit üblichen JPEG- oder PNG-Bildern.',
	'composer.shareWithHousehold': 'Mit dem Haushalt teilen',
	// The short forms under the write field (docs/dev/02 §2.22.1).
	'home.forms.or': 'Oder nimm ein Formular:',
	'home.forms.gift': 'Geschenkidee',
	'home.forms.todo': 'Todo',
	'home.forms.forWhom': 'Für wen',
	'home.forms.aboutWhom': 'Über wen',
	'home.forms.choosePerson': 'Person wählen',
	'home.forms.what': 'Was?',
	'home.forms.whatPlaceholder': 'z. B. eine gusseiserne Teekanne',
	'home.forms.forWhen': 'Für wann?',
	'home.forms.anyTime': 'Irgendwann',
	'home.forms.birthday': 'Geburtstag',
	'home.forms.christmas': 'Weihnachten',
	'home.forms.todoWhat': 'Was ist zu tun?',
	'home.forms.todoPlaceholder': 'z. B. das Buch zurückgeben',
	'home.forms.byWhen': 'Bis wann?',
	'home.forms.today': 'Heute',
	'home.forms.tomorrow': 'Morgen',
	'home.forms.week': 'Innerhalb einer Woche',
	'home.forms.noDay': 'Ohne Tag',
	'home.forms.saveIdea': 'Idee speichern',
	'home.forms.saveTodo': 'Todo speichern',
	'home.forms.needPersonGift': 'Wähle, für wen die Idee ist.',
	'home.forms.needPersonTodo': 'Wähle, um wen es beim Todo geht.',
	'home.forms.needIdea': 'Sag, was die Idee ist.',
	'home.forms.needTodo': 'Sag, was zu tun ist.',
	'home.forms.open': 'Öffnen',
	'home.forms.offline':
		'Dieses Formular braucht eine Verbindung. Was du getippt hast, bleibt hier.',
	'home.forms.person': 'Neue Person',
	'home.forms.personLead': 'Vorname plus Nachname oder eine kurze Zeile genügt.',
	'home.forms.firstName': 'Vorname',
	'home.forms.lastName': 'Nachname',
	'home.forms.about': 'Eine Zeile zur Person',
	'home.forms.aboutOptional': 'Eine Zeile zur Person (optional)',
	'home.forms.aboutPlaceholder': 'z. B. eine Nachbarin, am See kennengelernt',
	'home.forms.addPerson': 'Person hinzufügen',
	'home.forms.needFirstName': 'Ein Vorname wird gebraucht.',
	'home.forms.personAdded': (p: { name: string }) => `Hinzugefügt: ${p.name}`,
	'home.forms.textNotSaved': 'Der Text, den du oben getippt hast, wird dabei nicht gespeichert.'
};
