export const errors = {
	'errors.contact.birthDateFormat':
		'A birth date must be YYYY-MM-DD, or --MM-DD when the year is unknown.',
	'errors.contact.namePartsInvalid': 'The name parts could not be read. Please try again.',
	'errors.contact.emptyLastName': 'A last name cannot be empty.',
	'errors.contact.lastNameWouldOverwrite': (p: { name: string }) =>
		`${p.name} already has a different last name. Tick them to replace it.`,
	'errors.contact.lastNameChanged': (p: { name: string }) =>
		`${p.name}’s name has changed since — nothing was taken back.`,
	'errors.contact.emptyName': 'A name cannot be empty.',
	'errors.contact.invalidGender': 'Choose female, male or diverse.',
	'errors.contact.jobFieldTooLong': (p: { max: number }) =>
		`Keep the job title and the company to ${p.max} characters each.`,
	'errors.contact.needsSomethingToKnowThemBy':
		'Add a last name or a description, so this person can be told apart from others of the same name later.',
	'errors.contact.emptyDescription': 'Write something to know them by.',
	'errors.contact.needAName': 'Please enter at least a name or nickname.',
	'errors.contact.couldNotCreate': 'Could not add the person.',
	'errors.self.notFound': 'That person is not one you can pick as yourself.',
	'errors.form.checkAndRetry': 'Please check the form and try again.',
	'errors.form.empty': 'Write what the description should look like, or go back to the default.',
	'errors.form.long': (p: { max: number }) => `The form takes at most ${p.max} characters.`,

	'errors.relationship.toThemselves': 'A person cannot be in a relationship with themselves.',
	'errors.relationship.duplicate': 'That relationship already exists.',
	'errors.relationship.contradiction':
		'These two are already linked the other way round, and that cannot hold in both directions. Remove the existing link first.',
	'errors.relationship.alreadyTied': (p: { tie: string; name: string }) =>
		`That is already on record the other way: ${p.tie} ${p.name}. Correct that link instead of adding a second one.`,
	/** For a refusal that names no link; the wording above is the one a reader should meet. */
	'errors.relationship.alreadyRomantic': (p: { name: string }) =>
		`There is already a partnership on record with ${p.name}. Correct that one instead of adding a second.`,
	'errors.relationship.romanticTaken': (p: { name: string; partner: string }) =>
		`${p.name} is already with ${p.partner}, and that partnership still holds. Mark it as former first.`,
	'errors.relationship.takeBackSurvivorTaken': (p: { name: string; partner: string }) =>
		`${p.name} is with ${p.partner} by now, and that partnership still holds. Set one of the two to former first.`,
	'errors.relationship.parentsComplete': (p: { name: string; max: number }) =>
		`${p.name} already has ${p.max} parents. Correct one of them instead of adding another.`,
	'errors.relationship.adoptiveParentsComplete': (p: { name: string; max: number }) =>
		`${p.name} already has ${p.max} adoptive parents. Correct one of them instead of adding another.`,
	'errors.relationship.noSuchDay': (p: { day: string }) => `${p.day} is not a day that exists.`,
	'errors.relationship.parentKindOnlyForParents': 'Only a parent link has a kind.',
	'errors.relationship.noSuchParentKind': 'That kind of parent does not exist.',
	'errors.relationship.untilBeforeSince': 'A relationship cannot end before it began.',
	'errors.relationship.currentOrFormer': 'A relationship is either current or former.',
	/** One refused person of a batch, by name, before the reason (docs/dev/02 §2.4). */
	'errors.relationship.refusedFor': (p: { name: string; reason: string }) =>
		`${p.name}: ${p.reason}`,

	'errors.relationshipType.needsLabel': 'A relationship type needs a label.',
	'errors.relationshipType.needsBothLabels':
		'A type that reads differently from each side needs both labels.',
	'errors.relationshipType.labelTooLong': (p: { max: number }) =>
		`A label is at most ${p.max} characters.`,
	'errors.relationshipType.unknownCategory': (p: { category: string }) =>
		`${p.category} is not a relationship category.`,
	'errors.relationshipType.unnameable': (p: { label: string }) =>
		`"${p.label}" has no letters or digits to name it by.`,
	'errors.relationshipType.taken': (p: { label: string }) =>
		`A relationship type named like "${p.label}" already exists.`,
	'errors.relationshipType.builtIn':
		'The built-in relationship types cannot be changed or removed.',
	'errors.relationshipType.inUse': (p: { count: number }) =>
		p.count === 1
			? '1 relationship still uses this type. Change it first.'
			: `${p.count} relationships still use this type. Change them first.`,
	'errors.relationshipType.mergeIntoItself': 'A relationship type cannot be merged into itself.',
	'errors.relationshipType.mergeShape':
		'Only types that both read the same from each side, or both read differently, can be merged.',

	'errors.date.unknownKind': (p: { kind: string }) => `Unknown important date kind: ${p.kind}`,
	'errors.date.format': 'A date must be YYYY-MM-DD, or --MM-DD without a year.',
	'errors.date.noSuchDay': (p: { day: string }) =>
		`There is no such day in the calendar: ${p.day}.`,
	'errors.date.checkDay': 'Please check the day',
	'errors.date.noBirthday': 'This person has no birthday day to mute.',
	'errors.date.needsLabel': 'Give the date a name so it means something later.',
	'errors.date.couldNotAdd': 'Could not add the date.',
	'errors.date.estimateOutOfRange': (p: { max: number }) =>
		`Enter an age from 0 to ${p.max} years.`,
	'errors.date.birthdayChanged': 'The birthday was changed meanwhile. Check it and save again.',
	'errors.date.birthDayOnRecord':
		'The profile already has this birthday with its day. Add the birthday with its year instead.',

	'errors.interaction.unknownKind': (p: { kind: string }) => `Unknown interaction kind: ${p.kind}`,
	'errors.interaction.dayFormat': 'The day must be YYYY-MM-DD.',
	'errors.interaction.noSuchDay': (p: { day: string }) =>
		`There is no such day in the calendar: ${p.day}.`,
	'errors.interaction.selfParticipant':
		'The person the interaction is about cannot also be a participant.',
	'errors.interaction.couldNotLog': 'Could not log the interaction.',

	'errors.moment.couldNotSave': 'Could not save the moment.',
	'errors.command.idTaken': 'This was already sent as something else. Save it again as new.',
	'errors.command.malformed': 'Stella could not read what was sent. Save it again as new.',
	'errors.command.earlierChanged':
		'What Stella has from before your change can no longer be replaced. Correct it there, then discard this.',
	'errors.command.notQueueable': 'Only additions can wait to be sent.',
	'errors.command.photoParentGone': 'What this photo belongs to is no longer there to add it to.',
	'errors.changeSet.sameValue': 'Another row already changes this value. Save only one of them.',
	'errors.changeSet.tooLate': 'This can no longer be undone',
	'errors.moment.needsPerson':
		'Mention at least one person with @ so the moment has a place to go.',
	'errors.mention.ambiguous': (p: { handle: string; count: number; people: string }) =>
		`@${p.handle} could be ${p.count} people: ${p.people}. Pick the one you mean from the list that opens when you type @.`,

	'errors.image.empty': 'The image is empty.',
	'errors.image.tooLarge': 'The image is too large.',
	'errors.image.thumbEmpty': 'The thumbnail is empty.',
	'errors.image.thumbTooLarge': 'The thumbnail is too large.',
	'errors.image.unsupportedFormat': 'Unsupported image format.',
	'errors.image.formatMismatch': 'Thumbnail format mismatch.',
	'errors.image.takenAt': "The photo's capture date can't be right.",
	'errors.image.cropOutside': 'The chosen square does not fit inside the photo.',
	'errors.image.dimensions': 'Invalid image dimensions.',
	'errors.caption.tooLong': (p: { max: number }) => `A caption can be at most ${p.max} characters.`,

	'errors.moment.needText': 'Write what happened first.',
	'errors.moment.badDay': 'Please pick a valid day.',
	'errors.moment.photoFailed': 'The moment was saved, but a photo could not be added.',
	'errors.journal.badDay': 'Please pick a valid date.',
	'errors.circle.needCircleName': 'Please name the circle.',
	'errors.circle.choosePerson': 'Please choose a person.',
	'errors.circle.roleNameBlank': 'Give the role a name — to take roles away, use Select.',
	'errors.relationshipType.gone': 'That relationship type is gone.',
	'errors.notFound': 'Not found',
	'errors.notSignedIn': 'Not signed in',
	'errors.person.notFound': 'That person could not be found.',
	'errors.contact.notFound': 'Contact not found',
	'errors.home.notFound': 'That address has changed in the meantime. Please look again.',
	'errors.home.pickSomeone': 'Pick who lives there too.',
	'errors.contact.surpriseStays':
		'This person is in a surprise gift for a member of the household. Deleting them would give it away.',
	'errors.merge.choose': 'Choose who to merge in.',
	'errors.merge.failed': 'That person could not be merged in.',
	'errors.merge.wouldHide': (p: { keep: string; mergedAway: string }) =>
		`${p.keep} is private and ${p.mergedAway} is shared: merged, everything the household wrote about ${p.mergedAway} would be hidden from everyone but you. Make ${p.keep} shared first.`,
	'errors.merge.revealsPrivate': (p: { keep: string; mergedAway: string }) =>
		`${p.mergedAway} is private and ${p.keep} is shared: merged, what the household can see of ${p.mergedAway}'s notes, photos and entries will become visible to everyone. Tick the box to go on.`,
	'errors.relationship.needPersonAndType': 'Please choose a person and a relationship type.',
	'errors.relationship.couldNotAdd': 'Could not add the relationship.',
	'errors.relationship.couldNotSave': 'Could not save the relationship.',
	'errors.relationship.notFound': 'That relationship could not be found.',
	'errors.relationship.badSuggestion': 'That suggestion could not be read.',
	'errors.note.empty': 'Please write something before saving.',
	'errors.note.couldNotSave': 'Could not save the note.',
	'errors.note.gone': 'This note is no longer there.',
	'errors.gift.needRecipient': 'Choose whom the gift is for.',
	'errors.gift.needTitle': 'A gift needs a name.',
	'errors.gift.badValue': 'Enter a whole number, like 45.',
	'errors.gift.badLink': 'The link must be a web address.',
	'errors.gift.needDay': 'Please choose the day.',
	'errors.gift.noSuchDay': (p: { day: string }) => `There is no ${p.day}.`,
	'errors.gift.alreadyGiven': 'This gift was already given.',
	'errors.gift.gone': 'This gift is no longer there.',
	'errors.gift.ownSurprise': 'You cannot keep a gift from yourself — it is for you.',
	'errors.gift.giverIsRecipient': 'A gift cannot come from the person it is for.',
	'errors.gift.giverGone': 'That giver is no longer here — choose someone else.',
	'errors.gift.notBought': 'Only a bought gift can go to someone else.',
	'errors.gift.sameRecipient': 'The gift is already for them.',
	'errors.gift.recipientGone': 'That person is no longer here — choose someone else.',
	'errors.giftGroup.recipients': 'Choose who the idea is for — up to 50 people.',
	'errors.giftGroup.nobody': 'Nobody can get this idea for that time. Choose another.',
	'errors.giftGroup.noneToGive':
		'Nobody is left to set: each idea has a giver or is already bought.',
	'errors.giftGroup.surpriseStays':
		'This is a surprise for a member of the household. On their own, the other gifts would give it away.',
	'errors.gift.couldNotSave': 'Could not save the gift.',
	'errors.stock.gone': 'This item is no longer in the stock.',
	'errors.stock.badCount': (p: { max: number }) => `Enter how many, from 1 to ${p.max}.`,
	'errors.stock.belowAssigned': (p: { count: number }) =>
		p.count === 1 ? '1 is already assigned.' : `${p.count} are already assigned.`,
	'errors.stock.badAge': (p: { max: number }) => `Enter an age from 1 to ${p.max}.`,
	'errors.stock.agesReversed': 'The second age must not be below the first.',
	'errors.stock.badCode':
		'The last digit does not fit the others: a typo? Check the number or clear the field.',
	'errors.stock.badCodeShape':
		'A product code has 8, 12 or 13 digits. Check the number or clear the field.',
	'errors.stock.longDescription': (p: { max: number }) =>
		`A description takes at most ${p.max} characters.`,
	'errors.stock.badPicture': 'This picture cannot be used. Try another one.',
	'errors.stock.boughtLater': 'The day it was bought cannot be in the future.',
	'errors.stock.couldNotSave': 'Could not save the item.',
	'errors.stock.noOneChosen': 'Choose whom it is for.',
	'errors.stock.noneFree': 'Nothing of it is free any more.',
	'errors.stock.notEnoughFree': (p: { count: number }) =>
		p.count === 1 ? 'Only 1 is still free.' : `Only ${p.count} are still free.`,
	'errors.stock.alreadyHasOne': (p: { name: string }) => `${p.name} already has one.`,
	'errors.stock.noBirthday': (p: { name: string }) =>
		`${p.name} has no birthday on record: choose Christmas or Now.`,
	'errors.stock.backInstead': 'A present from the stock goes back to the stock instead.',
	'errors.stock.couldNotAssign': 'Could not assign it.',
	'errors.gift.badWhen': 'Please choose when the idea is for.',
	'errors.gift.record.nothing': 'Tick a gift or write one down.',
	'errors.gift.record.needRecipient': 'Choose whom each gift was for.',
	'errors.gift.record.needGiver': 'A gift to us needs the person it came from.',
	'errors.gift.record.stopped': (p: { saved: number; reason: string }) =>
		`${p.saved} saved, then this one was not: ${p.reason}`,
	'errors.when.needsBirthYear': 'An age needs their birth year, or an estimate of it.',
	'errors.when.birthdayPassed': 'That birthday is over. Choose a later one.',
	'errors.when.christmasPassed': 'That Christmas is over. Choose a later age.',
	'errors.when.dayPassed': 'That day is over. Choose one still ahead.',
	'errors.when.monthPassed': 'That month is over. Choose one still ahead.',
	'errors.when.noSuchDay': 'There is no such day.',
	'errors.when.badAge': 'Choose an age from 1 to 150.',
	'errors.plan.needTitle': 'Write what you want to do.',
	'errors.plan.badLink': 'The link must be a web address.',
	'errors.plan.gone': 'This idea is no longer there.',
	'errors.plan.moved': 'This idea is on another day now, so nothing was changed.',
	'errors.plan.ownSurprise': 'You cannot keep an idea from yourself — it is with you.',
	'errors.plan.couldNotSave': 'Could not save the idea.',
	'errors.plan.badWhen': 'Please choose when it is for.',
	'errors.todo.needTitle': 'Write what needs doing.',
	'errors.todo.needDay': 'Please choose the day.',
	'errors.todo.noSuchDay': (p: { day: string }) => `There is no ${p.day}.`,
	'errors.todo.gone': 'This to-do is no longer there.',
	'errors.todo.couldNotSave': 'Could not save the to-do.',
	'errors.field.needKindAndValue': 'Please choose a type and enter a value.',
	'errors.field.needValue': 'Write something, or remove it instead.',
	'errors.field.gone': 'That entry has changed in the meantime. Please look again.',
	'errors.field.couldNotAdd': 'Could not add the field.',
	'errors.date.needKindAndDay': 'Please choose a kind and a day.',
	'errors.interaction.needKindAndDay': 'Please choose what happened and on which day.',
	'errors.interaction.participantNotFound': 'One of the participants could not be found.',
	'errors.interaction.gone': 'This interaction is no longer there.',
	'errors.tag.needName': 'Please enter a tag name.',
	'errors.tag.couldNotAdd': 'Could not add the tag.',
	'errors.image.chooseOne': 'Please choose an image.',
	'errors.caption.unreadable': 'Could not read that caption.',
	'errors.photo.onlyOwnerCaption': 'Only the person who added a photo can caption it.',
	'errors.photo.onlyOwnerChange': 'Only the person who added a photo can change it.',
	'errors.photo.onlyOwnerRemove':
		'Only the person who added a photo, or an admin on a shared one, can remove it.',
	'errors.photo.unreadable': 'Could not read that photo.',
	'errors.photo.notFound': 'That photo could not be found.',
	'errors.photo.fromImmichGone':
		'This photo is no longer available from Immich. Reload the page and try again.',
	'errors.photo.immichNotConnected': 'Immich is not connected, so no photo can be picked from it.',
	'errors.circle.needName': 'Please enter a circle name.',
	'errors.circle.couldNotAdd': 'Could not add the circle.',
	'errors.circle.notFound': 'Circle not found',
	'errors.circle.notMember': 'This person isn’t in that circle (any more).',
	'errors.circle.periodBackwards': 'The period can’t end before it starts.',
	'errors.circle.loop': (p: { name: string }) =>
		`That won’t work: ${p.name} would end up inside itself. Please choose another circle.`,
	'errors.circle.parentNotFound': 'That circle isn’t there (any more). Please choose another one.',
	'errors.circle.arrangeGone': 'That circle isn’t there (any more). Please reload the page.',
	'errors.circle.arrangeStale':
		'The circles changed in the meantime. Please check the page and try again.',
	'errors.circle.arrangeNothing': 'Nothing to change: everyone is already there.',
	'errors.circlePhoto.unknownRole': 'Pick one of the circle’s roles, or no role.',
	'errors.admin.only': 'Only an admin can do this.',
	'errors.member.notYourself': 'You can’t remove yourself. Another admin can.',
	'errors.member.gone': 'This member is no longer in the household.',
	'errors.member.notFormer': 'This member already belongs to the household.',
	'errors.export.adminOnly': 'Only the household admin can export.',
	'errors.story.badCursor': 'Malformed activity cursor',
	'errors.journal.couldNotSave': 'Could not save the moment.',
	'errors.apiToken.emptyName': 'Please name the token, so you can tell later what it is for.',
	'errors.journal.gone': 'This entry is no longer there.',
	'errors.journal.noSubject': 'A moment is about at least one person. To drop it, remove it.',
	'errors.journal.subjectNotAllowed':
		'A shared moment can only be about people the whole household sees.',
	// The screen an address that leads nowhere lands on (docs/dev/design/screens/across-screens.md).
	'errors.stranded.person': 'This person is no longer here',
	'errors.stranded.personHint':
		'The link may be old: they were merged into someone else, or removed.',
	'errors.stranded.allPeople': 'All people',
	'errors.stranded.circle': 'This circle is no longer here',
	'errors.stranded.circleHint': 'The link may be old: the circle was deleted.',
	'errors.stranded.allCircles': 'All circles',
	'errors.stranded.immich': 'Immich is not connected',
	'errors.stranded.immichHint':
		'Whoever runs Stella connects Immich on the server (see the install guide); its section then shows in Settings.',
	'errors.stranded.setting': 'This setting does not exist',
	'errors.stranded.settingHint': 'Every setting is listed under Settings.',
	'errors.stranded.page': 'This page does not exist',
	'errors.stranded.pageHint': 'The address may be mistyped or old.',
	'errors.stranded.failed': 'Something went wrong',
	'errors.unexpected': (p: { requestId: string }) =>
		`Something went wrong on our side. If it happens again, mention this reference: ${p.requestId}`
};

/** The key set every translation of this area has to provide. */
export type ErrorsMessages = typeof errors;
