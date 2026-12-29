import type { ErrorsMessages } from '../en/errors';

/** German for `messages/en/errors.ts`. */
export const errors: ErrorsMessages = {
	'errors.contact.birthDateFormat':
		'Ein Geburtsdatum muss JJJJ-MM-TT lauten – oder --MM-TT, wenn das Jahr unbekannt ist.',
	'errors.contact.namePartsInvalid':
		'Die Namensteile konnten nicht gelesen werden. Bitte nochmals versuchen.',
	'errors.contact.emptyLastName': 'Ein Nachname darf nicht leer sein.',
	'errors.contact.lastNameWouldOverwrite': (p) =>
		`${p.name} hat schon einen anderen Nachnamen. Zum Ersetzen die Person ankreuzen.`,
	'errors.contact.lastNameChanged': (p) =>
		`Der Name von ${p.name} wurde inzwischen geändert – nichts wurde zurückgenommen.`,
	'errors.contact.emptyName': 'Ein Name darf nicht leer sein.',
	'errors.contact.invalidGender': 'Bitte weiblich, männlich oder divers wählen.',
	'errors.contact.jobFieldTooLong': (p) =>
		`Berufsbezeichnung und Firma höchstens je ${p.max} Zeichen.`,
	'errors.contact.needsSomethingToKnowThemBy':
		'Gib einen Nachnamen oder eine Beschreibung an, damit man die Person später von anderen mit demselben Namen unterscheiden kann.',
	'errors.contact.emptyDescription': 'Schreib etwas, woran man die Person erkennt.',
	'errors.contact.needAName': 'Bitte gib wenigstens einen Namen oder Spitznamen ein.',
	'errors.contact.couldNotCreate': 'Die Person konnte nicht angelegt werden.',
	'errors.self.notFound': 'Diese Person kannst du nicht als dich selbst wählen.',
	'errors.form.checkAndRetry': 'Bitte prüfe das Formular und versuche es erneut.',
	'errors.form.empty': 'Schreib, wie die Beschreibung aussehen soll, oder geh zurück zum Standard.',
	'errors.form.long': (p) => `Die Form fasst höchstens ${p.max} Zeichen.`,

	'errors.relationship.toThemselves': 'Niemand kann mit sich selbst in Beziehung stehen.',
	'errors.relationship.duplicate': 'Diese Beziehung gibt es schon.',
	'errors.relationship.contradiction':
		'Diese beiden sind bereits andersherum verbunden, und das kann nicht in beide Richtungen stimmen. Entferne zuerst die bestehende Verbindung.',
	'errors.relationship.alreadyTied': (p) =>
		`Das steht schon anders da: ${p.tie} ${p.name}. Ändere lieber diese Beziehung, statt eine zweite anzulegen.`,
	'errors.relationship.alreadyRomantic': (p) =>
		`Mit ${p.name} ist schon eine Partnerschaft festgehalten. Ändere lieber diese, statt eine zweite anzulegen.`,
	'errors.relationship.romanticTaken': (p) =>
		`${p.name} ist bereits mit ${p.partner} zusammen, und diese Partnerschaft besteht noch. Setze sie zuerst auf ehemalig.`,
	'errors.relationship.takeBackSurvivorTaken': (p: { name: string; partner: string }) =>
		`${p.name} ist inzwischen mit ${p.partner} zusammen, und diese Partnerschaft besteht noch. Setze zuerst eine der beiden auf ehemalig.`,
	'errors.relationship.parentsComplete': (p) =>
		`${p.name} hat bereits ${p.max} Elternteile. Ändere einen davon, statt einen weiteren anzulegen.`,
	'errors.relationship.adoptiveParentsComplete': (p) =>
		`${p.name} hat bereits ${p.max} Adoptivelternteile. Ändere einen davon, statt einen weiteren anzulegen.`,
	'errors.relationship.noSuchDay': (p) => `${p.day} ist kein Tag, den es gibt.`,
	'errors.relationship.parentKindOnlyForParents': 'Nur eine Eltern-Verbindung hat eine Art.',
	'errors.relationship.noSuchParentKind': 'Diese Art Elternteil gibt es nicht.',
	'errors.relationship.untilBeforeSince':
		'Eine Beziehung kann nicht enden, bevor sie begonnen hat.',
	'errors.relationship.currentOrFormer': 'Eine Beziehung ist entweder aktuell oder ehemalig.',
	'errors.relationship.refusedFor': (p) => `${p.name}: ${p.reason}`,

	'errors.relationshipType.needsLabel': 'Eine Beziehungsart braucht eine Bezeichnung.',
	'errors.relationshipType.needsBothLabels':
		'Eine Art, die sich von beiden Seiten unterschiedlich liest, braucht beide Bezeichnungen.',
	'errors.relationshipType.labelTooLong': (p) =>
		`Eine Bezeichnung darf höchstens ${p.max} Zeichen lang sein.`,
	'errors.relationshipType.unknownCategory': (p) => `${p.category} ist keine Beziehungskategorie.`,
	'errors.relationshipType.unnameable': (p) =>
		`„${p.label}“ enthält keine Buchstaben oder Ziffern, nach denen sich benennen ließe.`,
	'errors.relationshipType.taken': (p) => `Eine Beziehungsart wie „${p.label}“ gibt es schon.`,
	'errors.relationshipType.builtIn':
		'Die mitgelieferten Beziehungsarten lassen sich weder ändern noch entfernen.',
	'errors.relationshipType.inUse': (p) =>
		p.count === 1
			? '1 Beziehung nutzt diese Art noch. Ändere sie zuerst.'
			: `${p.count} Beziehungen nutzen diese Art noch. Ändere sie zuerst.`,
	'errors.relationshipType.mergeIntoItself':
		'Eine Beziehungsart lässt sich nicht mit sich selbst zusammenführen.',
	'errors.relationshipType.mergeShape':
		'Zusammenführen lassen sich nur Arten, die beide von jeder Seite gleich lauten oder beide verschieden.',

	'errors.date.unknownKind': (p) => `Unbekannte Art von Datum: ${p.kind}`,
	'errors.date.format': 'Ein Datum muss JJJJ-MM-TT lauten – oder --MM-TT ohne Jahr.',
	'errors.date.noSuchDay': (p) => `Diesen Tag gibt es im Kalender nicht: ${p.day}.`,
	'errors.date.checkDay': 'Bitte prüfe den Tag',
	'errors.date.noBirthday': 'Diese Person hat keinen Geburtstag, den man stummschalten könnte.',
	'errors.date.needsLabel': 'Gib dem Datum einen Namen, damit es später etwas bedeutet.',
	'errors.date.couldNotAdd': 'Das Datum konnte nicht hinzugefügt werden.',
	'errors.date.estimateOutOfRange': (p) => `Gib ein Alter von 0 bis ${p.max} Jahren an.`,
	'errors.date.birthdayChanged':
		'Der Geburtstag wurde inzwischen geändert. Prüfe ihn und speichere noch einmal.',
	'errors.date.birthDayOnRecord':
		'Das Profil kennt den Geburtstag schon mit Tag. Trag ihn stattdessen mit Jahr ein.',

	'errors.interaction.unknownKind': (p) => `Unbekannte Art von Kontakt: ${p.kind}`,
	'errors.interaction.dayFormat': 'Der Tag muss JJJJ-MM-TT lauten.',
	'errors.interaction.noSuchDay': (p) => `Diesen Tag gibt es im Kalender nicht: ${p.day}.`,
	'errors.interaction.selfParticipant':
		'Die Person, um die es geht, kann nicht zugleich beteiligt sein.',
	'errors.interaction.couldNotLog': 'Der Kontakt konnte nicht festgehalten werden.',

	'errors.moment.couldNotSave': 'Der Moment konnte nicht gespeichert werden.',
	'errors.command.idTaken':
		'Das wurde schon als etwas anderes gesendet. Speichere es noch einmal als neu.',
	'errors.command.earlierChanged':
		'Was Stella von vor deiner Änderung hat, lässt sich nicht mehr ersetzen. Korrigiere es dort und verwirf das hier.',
	'errors.command.malformed':
		'Stella konnte nicht lesen, was gesendet wurde. Speichere es noch einmal als neu.',
	'errors.command.notQueueable': 'Nur Hinzugefügtes kann auf das Senden warten.',
	'errors.command.photoParentGone':
		'Wozu dieses Foto gehört, ist nicht mehr da, um es hinzuzufügen.',
	'errors.changeSet.sameValue':
		'Eine andere Zeile ändert diesen Wert schon. Speichere nur eine davon.',
	'errors.changeSet.tooLate': 'Das lässt sich nicht mehr zurücknehmen',
	'errors.moment.needsPerson':
		'Erwähne mit @ mindestens eine Person, damit der Moment einen Ort hat.',
	'errors.mention.ambiguous': (p) =>
		`@${p.handle} passt auf ${p.count} Personen: ${p.people}. Wähle in der Liste, die sich beim Tippen von @ öffnet, wer gemeint ist.`,

	'errors.image.empty': 'Das Bild ist leer.',
	'errors.image.tooLarge': 'Das Bild ist zu groß.',
	'errors.image.thumbEmpty': 'Das Vorschaubild ist leer.',
	'errors.image.thumbTooLarge': 'Das Vorschaubild ist zu groß.',
	'errors.image.unsupportedFormat': 'Nicht unterstütztes Bildformat.',
	'errors.image.formatMismatch': 'Das Format des Vorschaubilds passt nicht.',
	'errors.image.takenAt': 'Das Aufnahmedatum des Fotos kann nicht stimmen.',
	'errors.image.cropOutside': 'Der gewählte Ausschnitt passt nicht ins Foto.',
	'errors.image.dimensions': 'Ungültige Bildabmessungen.',
	'errors.caption.tooLong': (p) => `Eine Bildunterschrift darf höchstens ${p.max} Zeichen haben.`,

	'errors.moment.needText': 'Schreib zuerst, was passiert ist.',
	'errors.moment.badDay': 'Bitte wähle einen gültigen Tag.',
	'errors.moment.photoFailed':
		'Der Moment wurde gespeichert, ein Foto ließ sich aber nicht hinzufügen.',
	'errors.journal.badDay': 'Bitte wähle ein gültiges Datum.',
	'errors.circle.needCircleName': 'Bitte gib dem Kreis einen Namen.',
	'errors.circle.choosePerson': 'Bitte wähle eine Person.',
	'errors.circle.roleNameBlank': 'Gib der Rolle einen Namen – Rollen entfernst du über Auswählen.',
	'errors.relationshipType.gone': 'Diese Beziehungsart gibt es nicht mehr.',
	'errors.notFound': 'Nicht gefunden',
	'errors.notSignedIn': 'Nicht angemeldet',
	'errors.person.notFound': 'Diese Person war nicht zu finden.',
	'errors.contact.notFound': 'Kontakt nicht gefunden',
	'errors.home.notFound': 'Diese Adresse hat sich inzwischen geändert. Bitte schau nochmals nach.',
	'errors.home.pickSomeone': 'Wähle, wer auch dort wohnt.',
	'errors.contact.surpriseStays':
		'Diese Person gehört zu einem Überraschungsgeschenk für ein Mitglied des Haushalts. Sie zu löschen würde es verraten.',
	'errors.merge.choose': 'Wähle, wer zusammengeführt werden soll.',
	'errors.merge.failed': 'Diese Person konnte nicht zusammengeführt werden.',
	'errors.merge.wouldHide': (p: { keep: string; mergedAway: string }) =>
		`${p.keep} ist privat und ${p.mergedAway} geteilt: Zusammengeführt wäre alles, was der Haushalt über ${p.mergedAway} geschrieben hat, für alle außer dir verborgen. Teile ${p.keep} zuerst.`,
	'errors.merge.revealsPrivate': (p: { keep: string; mergedAway: string }) =>
		`${p.mergedAway} ist privat und ${p.keep} geteilt: Zusammengeführt wird, was vom Haushalt bei ${p.mergedAway} gesehen werden kann (Notizen, Fotos, Einträge), für alle sichtbar. Setze das Häkchen, um fortzufahren.`,
	'errors.relationship.needPersonAndType': 'Bitte wähle eine Person und eine Beziehungsart.',
	'errors.relationship.couldNotAdd': 'Die Beziehung konnte nicht hinzugefügt werden.',
	'errors.relationship.couldNotSave': 'Die Beziehung konnte nicht gespeichert werden.',
	'errors.relationship.notFound': 'Diese Beziehung war nicht zu finden.',
	'errors.relationship.badSuggestion': 'Dieser Vorschlag war nicht zu lesen.',
	'errors.note.empty': 'Bitte schreibe etwas, bevor du speicherst.',
	'errors.note.couldNotSave': 'Die Notiz konnte nicht gespeichert werden.',
	'errors.note.gone': 'Diese Notiz gibt es nicht mehr.',
	'errors.gift.needRecipient': 'Wähle, für wen das Geschenk ist.',
	'errors.gift.needTitle': 'Ein Geschenk braucht einen Namen.',
	'errors.gift.badValue': 'Gib eine ganze Zahl ein, etwa 45.',
	'errors.gift.badLink': 'Der Link muss eine Webadresse sein.',
	'errors.gift.needDay': 'Bitte wähle den Tag.',
	'errors.gift.noSuchDay': (p: { day: string }) => `Den ${p.day} gibt es nicht.`,
	'errors.gift.alreadyGiven': 'Dieses Geschenk wurde schon verschenkt.',
	'errors.gift.gone': 'Dieses Geschenk gibt es nicht mehr.',
	'errors.gift.ownSurprise': 'Ein Geschenk für dich kannst du nicht vor dir selbst verbergen.',
	'errors.gift.giverIsRecipient': 'Ein Geschenk kann nicht von der Person kommen, für die es ist.',
	'errors.gift.giverGone': 'Diese Person gibt es hier nicht mehr – wähle jemand anderen.',
	'errors.gift.notBought': 'Nur ein besorgtes Geschenk kann an jemand anderen gehen.',
	'errors.gift.sameRecipient': 'Das Geschenk ist schon für diese Person.',
	'errors.gift.recipientGone': 'Diese Person gibt es hier nicht mehr – wähle jemand anderen.',
	'errors.giftGroup.recipients': 'Wähle, für wen die Idee ist – bis zu 50 Personen.',
	'errors.giftGroup.nobody':
		'Für diesen Zeitpunkt passt die Idee für niemanden. Wähle einen anderen.',
	'errors.giftGroup.noneToGive': 'Nichts zu setzen: Jede Idee hat schon jemanden oder ist besorgt.',
	'errors.giftGroup.surpriseStays':
		'Das ist eine Überraschung für ein Mitglied des Haushalts. Einzeln würden die anderen Geschenke sie verraten.',
	'errors.gift.couldNotSave': 'Das Geschenk konnte nicht gespeichert werden.',
	'errors.stock.gone': 'Dieses Stück ist nicht mehr im Vorrat.',
	'errors.stock.badCount': (p: { max: number }) => `Gib an, wie viele – 1 bis ${p.max}.`,
	'errors.stock.belowAssigned': (p: { count: number }) =>
		p.count === 1 ? '1 ist schon vergeben.' : `${p.count} sind schon vergeben.`,
	'errors.stock.badAge': (p: { max: number }) => `Gib ein Alter von 1 bis ${p.max} an.`,
	'errors.stock.agesReversed': 'Das zweite Alter darf nicht unter dem ersten liegen.',
	'errors.stock.badCode':
		'Die letzte Ziffer passt nicht zu den anderen: ein Tippfehler? Prüfe die Nummer oder leere das Feld.',
	'errors.stock.badCodeShape':
		'Ein Produktcode hat 8, 12 oder 13 Ziffern. Prüfe die Nummer oder leere das Feld.',
	'errors.stock.longDescription': (p: { max: number }) =>
		`Eine Beschreibung fasst höchstens ${p.max} Zeichen.`,
	'errors.stock.badPicture': 'Dieses Bild lässt sich nicht verwenden. Versuch ein anderes.',
	'errors.stock.boughtLater': 'Der Kauftag kann nicht in der Zukunft liegen.',
	'errors.stock.couldNotSave': 'Das Stück konnte nicht gespeichert werden.',
	'errors.stock.noOneChosen': 'Wähle, für wen es ist.',
	'errors.stock.noneFree': 'Davon ist nichts mehr frei.',
	'errors.stock.notEnoughFree': (p: { count: number }) =>
		p.count === 1 ? 'Nur noch 1 ist frei.' : `Nur noch ${p.count} sind frei.`,
	'errors.stock.alreadyHasOne': (p: { name: string }) => `${p.name} hat schon eins.`,
	'errors.stock.noBirthday': (p: { name: string }) =>
		`Für ${p.name} ist kein Geburtstag erfasst: wähle Weihnachten oder Jetzt.`,
	'errors.stock.backInstead': 'Ein Geschenk aus dem Vorrat geht stattdessen zurück in den Vorrat.',
	'errors.stock.couldNotAssign': 'Das konnte nicht vergeben werden.',
	'errors.gift.badWhen': 'Bitte wähle, wann die Idee gelten soll.',
	'errors.gift.record.nothing': 'Hake ein Geschenk an oder trag eines ein.',
	'errors.gift.record.needRecipient': 'Wähle bei jedem Geschenk, für wen es war.',
	'errors.gift.record.needGiver': 'Ein Geschenk an uns braucht die Person, von der es kam.',
	'errors.gift.record.stopped': (p: { saved: number; reason: string }) =>
		`${p.saved} eingetragen, dann ging eines nicht: ${p.reason}`,
	'errors.when.needsBirthYear': 'Für ein Alter braucht es das Geburtsjahr oder eine Schätzung.',
	'errors.when.birthdayPassed': 'Dieser Geburtstag ist vorbei. Wähle einen späteren.',
	'errors.when.christmasPassed': 'Dieses Weihnachten ist vorbei. Wähle ein späteres Alter.',
	'errors.when.dayPassed': 'Dieser Tag ist vorbei. Wähle einen, der noch kommt.',
	'errors.when.monthPassed': 'Dieser Monat ist vorbei. Wähle einen, der noch kommt.',
	'errors.when.noSuchDay': 'Diesen Tag gibt es nicht.',
	'errors.when.badAge': 'Wähle ein Alter von 1 bis 150.',
	'errors.plan.needTitle': 'Schreib, was ihr machen wollt.',
	'errors.plan.badLink': 'Der Link muss eine Webadresse sein.',
	'errors.plan.gone': 'Diese Idee gibt es nicht mehr.',
	'errors.plan.moved': 'Diese Idee liegt jetzt auf einem anderen Tag, daher wurde nichts geändert.',
	'errors.plan.ownSurprise':
		'Du kannst eine Idee nicht vor dir selbst verbergen – sie ist mit dir.',
	'errors.plan.couldNotSave': 'Die Idee konnte nicht gespeichert werden.',
	'errors.plan.badWhen': 'Bitte wähle, wann es sein soll.',
	'errors.todo.needTitle': 'Schreib, was zu tun ist.',
	'errors.todo.needDay': 'Bitte wähle den Tag.',
	'errors.todo.noSuchDay': (p: { day: string }) => `Den ${p.day} gibt es nicht.`,
	'errors.todo.gone': 'Dieses Todo gibt es nicht mehr.',
	'errors.todo.couldNotSave': 'Das Todo konnte nicht gespeichert werden.',
	'errors.field.needKindAndValue': 'Bitte wähle eine Art und gib einen Wert ein.',
	'errors.field.needValue': 'Schreib etwas hinein, oder entferne die Angabe.',
	'errors.field.gone': 'Dieser Eintrag wurde inzwischen geändert. Bitte schau nochmals.',
	'errors.field.couldNotAdd': 'Die Angabe konnte nicht hinzugefügt werden.',
	'errors.date.needKindAndDay': 'Bitte wähle eine Art und einen Tag.',
	'errors.interaction.needKindAndDay': 'Bitte wähle, was passiert ist und an welchem Tag.',
	'errors.interaction.participantNotFound': 'Eine der beteiligten Personen war nicht zu finden.',
	'errors.interaction.gone': 'Diesen Kontakt gibt es nicht mehr.',
	'errors.tag.needName': 'Bitte gib einen Namen für das Schlagwort ein.',
	'errors.tag.couldNotAdd': 'Das Schlagwort konnte nicht hinzugefügt werden.',
	'errors.image.chooseOne': 'Bitte wähle ein Bild.',
	'errors.caption.unreadable': 'Diese Bildunterschrift war nicht zu lesen.',
	'errors.photo.onlyOwnerCaption': 'Nur wer ein Foto hinzugefügt hat, kann es beschriften.',
	'errors.photo.onlyOwnerChange': 'Nur wer ein Foto hinzugefügt hat, kann es ändern.',
	'errors.photo.onlyOwnerRemove':
		'Nur wer ein Foto hinzugefügt hat – oder ein Admin bei einem geteilten – kann es entfernen.',
	'errors.photo.unreadable': 'Dieses Foto war nicht zu lesen.',
	'errors.photo.notFound': 'Dieses Foto war nicht zu finden.',
	'errors.photo.fromImmichGone':
		'Dieses Foto ist aus Immich nicht mehr verfügbar. Lade die Seite neu und versuche es noch einmal.',
	'errors.photo.immichNotConnected':
		'Immich ist nicht verbunden, daher lässt sich kein Foto daraus wählen.',
	'errors.circle.needName': 'Bitte gib einen Namen für den Kreis ein.',
	'errors.circle.couldNotAdd': 'Der Kreis konnte nicht hinzugefügt werden.',
	'errors.circle.notFound': 'Kreis nicht gefunden',
	'errors.circle.notMember': 'Diese Person ist nicht (mehr) in diesem Kreis.',
	'errors.circle.periodBackwards': 'Der Zeitraum kann nicht enden, bevor er beginnt.',
	'errors.circle.loop': (p) =>
		`Das geht nicht: ${p.name} läge sonst in sich selbst. Bitte einen anderen Kreis wählen.`,
	'errors.circle.parentNotFound': 'Diesen Kreis gibt es nicht (mehr). Bitte einen anderen wählen.',
	'errors.circle.arrangeGone': 'Diesen Kreis gibt es nicht (mehr). Bitte die Seite neu laden.',
	'errors.circle.arrangeStale':
		'Die Kreise haben sich inzwischen geändert. Bitte die Seite prüfen und es erneut versuchen.',
	'errors.circle.arrangeNothing': 'Nichts zu ändern: Alle sind schon dort.',
	'errors.circlePhoto.unknownRole': 'Wähle eine der Rollen des Kreises oder keine Rolle.',
	'errors.admin.only': 'Das kann nur die Haushalts-Administration.',
	'errors.member.notYourself':
		'Dich selbst kannst du nicht entfernen. Das kann eine andere Person aus der Administration.',
	'errors.member.gone': 'Diese Person gehört nicht mehr zum Haushalt.',
	'errors.member.notFormer': 'Diese Person gehört bereits zum Haushalt.',
	'errors.export.adminOnly': 'Nur die Haushalts-Administration kann exportieren.',
	'errors.story.badCursor': 'Fehlerhafter Verlaufs-Cursor',
	'errors.journal.couldNotSave': 'Der Moment konnte nicht gespeichert werden.',
	'errors.apiToken.emptyName':
		'Bitte gib dem Token einen Namen, damit du später weißt, wofür er ist.',
	'errors.journal.gone': 'Diesen Eintrag gibt es nicht mehr.',
	'errors.journal.noSubject':
		'Ein Moment handelt von mindestens einer Person. Um ihn loszuwerden, entferne ihn.',
	'errors.journal.subjectNotAllowed':
		'Ein geteilter Moment kann nur von Personen handeln, die der ganze Haushalt sieht.',
	'errors.stranded.person': 'Diese Person gibt es hier nicht mehr',
	'errors.stranded.personHint':
		'Der Link ist vielleicht veraltet: Sie wurde mit jemandem zusammengeführt oder entfernt.',
	'errors.stranded.allPeople': 'Alle Menschen',
	'errors.stranded.circle': 'Diesen Kreis gibt es hier nicht mehr',
	'errors.stranded.circleHint': 'Der Link ist vielleicht veraltet: Der Kreis wurde gelöscht.',
	'errors.stranded.allCircles': 'Alle Kreise',
	'errors.stranded.immich': 'Immich ist nicht verbunden',
	'errors.stranded.immichHint':
		'Wer Stella betreibt, verbindet Immich auf dem Server (siehe Installationsanleitung); danach steht es in den Einstellungen.',
	'errors.stranded.setting': 'Diese Einstellung gibt es nicht',
	'errors.stranded.settingHint': 'Alle Einstellungen stehen unter Einstellungen.',
	'errors.stranded.page': 'Diese Seite gibt es nicht',
	'errors.stranded.pageHint': 'Die Adresse ist vielleicht vertippt oder veraltet.',
	'errors.stranded.failed': 'Etwas ist schiefgegangen',
	'errors.unexpected': (p) =>
		`Bei uns ist etwas schiefgegangen. Passiert es wieder, nenne diese Kennung: ${p.requestId}`
};
