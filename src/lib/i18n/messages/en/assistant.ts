// The assistant: the reading behind *Continue* and *Ask* in the composer (docs/dev/02 §2.28).

/** The words a record was looked for by, and whose it was. */
interface NoRecordParams {
	text: string;
	name: string;
}

/** Someone's role as Stella works it out, and the people it follows from. */
interface WorkedOutParams {
	name: string;
	role: string;
	via: string | null;
}

type Counted = { count: number };

export const assistant = {
	// The model could not be asked: off, unloaded or too slow; the text stays.
	'assistant.error.tagGone': 'That tag has changed in the meantime. Sort it again.',
	'assistant.error.unreachable': 'The assistant isn’t reachable right now.',
	// It was asked but did not answer within the server's timeout.
	'assistant.error.timedOut': 'The assistant took too long to answer.',
	// A moment with photos stays; a sentence never takes a picture away.
	'assistant.error.momentHasPhotos':
		'This moment holds photos, so it stays. Open its page to remove it.',
	// It answered, but nothing that reads as suggestions.
	'assistant.error.unreadable': 'The assistant’s answer couldn’t be read. Try again.',
	'assistant.error.tooLong': 'Stella can read at most 4,000 characters. Shorten the text.',
	'assistant.error.failed': 'Reading the text didn’t work. Try again.',
	// The primary button with the assistant, and while the model reads.
	// The status line under the field while the model reads, and what to do when it failed.
	'assistant.continue': 'Continue',
	'assistant.saveMoment': 'Save as a moment',
	'assistant.askInstead': 'Answer it as a question',
	'assistant.wait.asking': 'Stella is looking it up.',
	'assistant.wait.slow': (p: { limit: number }) =>
		`This is taking longer than usual. Stella gives up after ${p.limit} seconds.`,
	'assistant.error.textKept': 'Your text is still here. Nothing was saved.',
	'assistant.wait.reading': 'Stella is reading your text.',
	'assistant.wait.cancel': 'Stop waiting for the assistant',
	'assistant.retry': 'Try again',
	'assistant.needsConnection': 'Needs a connection',
	// The preview under the field; on a phone, the sheet's second step and the way back.
	'assistant.head': 'What Stella would change',
	'assistant.headSub': 'Nothing is saved yet. Tap a value to correct it.',
	'assistant.suggestionsCount': (p: Counted) => `Suggestions (${p.count})`,
	'assistant.backToText': 'Text',
	'assistant.removing': 'Removing: please tick one by one',
	'assistant.removingSub': 'These rows are never ticked for you.',
	'assistant.saveItems': (p: Counted) => (p.count === 1 ? 'Save 1 item' : `Save ${p.count} items`),
	'assistant.nothingTicked': 'Nothing ticked',
	'assistant.questionsOpen': (p: Counted) =>
		p.count === 1 ? '1 question open' : `${p.count} questions open`,
	'assistant.filed': (p: Counted) => (p.count === 1 ? '1 item saved' : `${p.count} items saved`),
	// Saving the ticked rows together, and taking them back.
	'assistant.changedMeanwhile': 'Changed meanwhile, so nothing was saved.',
	'assistant.tooMany': (p: { count: number; max: number }) =>
		`${p.count} rows ticked; Stella saves at most ${p.max} at once.`,
	'assistant.undoAll': 'Undo everything',
	'assistant.undone': 'Everything undone',
	'assistant.undoneText': 'Your text is still here.',
	'assistant.editAgain': 'Edit the suggestion',
	'assistant.writeMore': 'Write something else',
	'assistant.undoKept': 'Left as it is, because it was changed meanwhile:',
	'assistant.undoFailed': 'Undoing didn’t work. Try again.',
	'assistant.momentStays': 'The moment stays: the journal entry holds more than this save wrote.',
	'assistant.momentNotRemoved': 'The moment could not be removed.',
	'assistant.openJournal': 'Open the journal',
	'assistant.momentPending': 'The moment is not saved yet.',
	'assistant.momentOnItsWay': 'The moment is already being sent. Remove it in the journal.',
	'assistant.stale': 'The text changed',
	'assistant.sortAgain': 'Read again',
	'assistant.nothing': 'There is nothing to change here.',
	'assistant.unread': (p: Counted) =>
		p.count === 1
			? 'One part couldn’t be read and is missing here. Please compare with your text.'
			: `${p.count} parts couldn’t be read and are missing here. Please compare with your text.`,
	// A change the text asks for that the assistant cannot make yet; what it is links to the person.
	'assistant.notYet': 'Not possible here yet:',
	'assistant.notYet.gift.received': (p: { name: string }) => `gift from ${p.name}`,
	'assistant.notYet.person.add': (p: { name: string }) => `add ${p.name} as a new person`,
	// A circle or a tag the text names that nobody has; Stella makes none here.
	'assistant.unknown.circle': (p: { name: string }) => `Stella knows no circle “${p.name}”`,
	'assistant.unknown.tag': (p: { name: string }) => `Stella knows no tag “${p.name}”`,
	// What each row does.
	'assistant.kind.moment': 'Keep the moment',
	'assistant.kind.note': 'Note a fact',
	'assistant.kind.gift': 'Note a gift idea',
	'assistant.kind.giftGiven': 'Record a gift',
	'assistant.kind.todo': 'Add a to-do',
	'assistant.kind.date': 'Add a date',
	'assistant.kind.plan': 'Note an outing idea',
	'assistant.kind.birthday': 'Record a birthday',
	'assistant.kind.birthdayChange': 'Change the birthday',
	'assistant.kind.school': 'Record the school',
	'assistant.kind.schoolChange': 'Change the school',
	'assistant.kind.newPerson': 'Add a new person',
	'assistant.kind.name': 'Change the name',
	'assistant.kind.died': 'Record a death',
	'assistant.kind.phone': 'Add a phone number',
	'assistant.kind.phoneChange': 'Change a phone number',
	'assistant.kind.phoneRemove': 'Remove a phone number',
	'assistant.kind.email': 'Add an email',
	'assistant.kind.emailChange': 'Change an email',
	'assistant.kind.emailRemove': 'Remove an email',
	'assistant.kind.address': 'Add an address',
	'assistant.kind.addressChange': 'Change an address',
	'assistant.kind.addressRemove': 'Remove an address',
	'assistant.kind.url': 'Add a website',
	'assistant.kind.urlChange': 'Change a website',
	'assistant.kind.urlRemove': 'Remove a website',
	'assistant.kind.social': 'Add a social profile',
	'assistant.kind.socialChange': 'Change a social profile',
	'assistant.kind.socialRemove': 'Remove a social profile',
	'assistant.kind.job': 'Add a job',
	'assistant.kind.jobChange': 'Change the job',
	'assistant.kind.jobRemove': 'Remove the job',
	'assistant.kind.relationship': 'Add a relationship',
	'assistant.kind.relationshipChange': 'Change a relationship',
	'assistant.kind.relationshipEnd': 'End a relationship',
	'assistant.kind.relationshipRemove': 'Remove a relationship',
	'assistant.kind.circleJoin': 'Add to a circle',
	'assistant.kind.circleLeave': 'Take out of a circle',
	'assistant.kind.tagAdd': 'Add a tag',
	'assistant.kind.tagRemove': 'Remove a tag',
	'assistant.kind.giftBought': 'Mark a gift as bought',
	'assistant.kind.giftMarkGiven': 'Mark a gift idea as given',
	'assistant.kind.giftRemove': 'Remove a gift idea',
	'assistant.kind.todoTick': 'Tick off a to-do',
	'assistant.kind.todoRemove': 'Remove a to-do',
	'assistant.kind.planDone': 'Tick off an outing',
	'assistant.kind.planRemove': 'Remove an outing',
	'assistant.kind.noteRemove': 'Remove a note',
	'assistant.kind.dateRemove': 'Remove a yearly date',
	// A person's whole record: archived, deleted or merged (§2.28.15).
	'assistant.kind.personArchive': 'Archive a person',
	'assistant.kind.personDelete': 'Delete a person',
	'assistant.kind.personMerge': 'Merge two people',
	'assistant.field.lost': 'Will be lost',
	'assistant.field.joined': 'Comes across',
	'assistant.field.stays': 'Stays',
	'assistant.field.goes': 'Goes',
	'assistant.count.none': 'nothing on record',
	'assistant.count.moment': (p: Counted) => (p.count === 1 ? '1 moment' : `${p.count} moments`),
	'assistant.count.note': (p: Counted) => (p.count === 1 ? '1 note' : `${p.count} notes`),
	'assistant.count.interaction': (p: Counted) =>
		p.count === 1 ? '1 logged contact' : `${p.count} logged contacts`,
	'assistant.count.photo': (p: Counted) => (p.count === 1 ? '1 photo' : `${p.count} photos`),
	'assistant.count.date': (p: Counted) => (p.count === 1 ? '1 date' : `${p.count} dates`),
	'assistant.count.field': (p: Counted) =>
		p.count === 1 ? '1 contact detail' : `${p.count} contact details`,
	'assistant.count.relationship': (p: Counted) =>
		p.count === 1 ? '1 relationship' : `${p.count} relationships`,
	'assistant.count.circle': (p: Counted) => (p.count === 1 ? '1 circle' : `${p.count} circles`),
	'assistant.count.tag': (p: Counted) => (p.count === 1 ? '1 tag' : `${p.count} tags`),
	'assistant.count.gift': (p: Counted) => (p.count === 1 ? '1 gift' : `${p.count} gifts`),
	'assistant.count.giftIdea': (p: Counted) =>
		p.count === 1 ? '1 gift idea' : `${p.count} gift ideas`,
	'assistant.count.todo': (p: Counted) => (p.count === 1 ? '1 to-do' : `${p.count} to-dos`),
	'assistant.count.plan': (p: Counted) => (p.count === 1 ? '1 outing' : `${p.count} outings`),
	'assistant.noWayBack.delete': (p: { name: string }) =>
		`This can’t be undone. Archiving only hides ${p.name}. What others keep private about ${p.name} goes too.`,
	'assistant.noWayBack.merge': 'This can’t be undone.',
	'assistant.archiveInstead': 'Archive instead',
	'assistant.swap': 'Swap',
	'assistant.adminOnly': 'Only an admin can do this.',
	'assistant.photosFirst': 'The photos belong to a moment. Save that one first.',
	'assistant.deleteForGood': (p: { name: string }) => `Delete ${p.name} for good`,
	'assistant.mergeInto': (p: { name: string; into: string }) => `Merge ${p.name} into ${p.into}`,
	'assistant.done': 'Done',
	'assistant.kind.contactLog': 'Log a contact',
	'assistant.kind.giftGroup': 'Note a group gift',
	'assistant.kind.giftAssign': 'Set who gives it',
	'assistant.kind.stockAdd': 'Stock',
	'assistant.kind.stockGive': 'Give from the stock',
	'assistant.kind.giftEdit': 'Change a gift',
	'assistant.kind.todoEdit': 'Change a to-do',
	'assistant.kind.planEdit': 'Change an outing',
	'assistant.kind.planBook': 'Mark an outing as booked',
	// The fields of a row, and the value one replaces.
	'assistant.field.title': 'Title',
	'assistant.field.from': 'From',
	'assistant.field.occasion': 'Occasion',
	'assistant.field.date': 'Date',
	'assistant.field.fact': 'Fact',
	'assistant.field.task': 'Task',
	'assistant.field.due': 'Due',
	'assistant.field.kind': 'Kind',
	'assistant.field.label': 'Label',
	'assistant.field.school': 'School',
	'assistant.field.firstName': 'First name',
	'assistant.field.lastName': 'Last name',
	'assistant.field.nickname': 'Nickname',
	'assistant.field.formerName': 'Former name',
	'assistant.field.shownAs': 'Shown as',
	'assistant.field.phone': 'Phone',
	'assistant.field.email': 'Email',
	'assistant.field.address': 'Address',
	'assistant.field.url': 'Website',
	'assistant.field.social': 'Social',
	'assistant.field.jobTitle': 'Job',
	'assistant.field.company': 'Employer',
	'assistant.field.contactKind': 'Kind',
	'assistant.field.which': 'Which one',
	'assistant.field.scope': 'For whom',
	'assistant.field.died': 'Died',
	'assistant.field.with': 'With',
	'assistant.field.circle': 'Circle',
	'assistant.field.tag': 'Tag',
	'assistant.field.ended': 'Ended',
	'assistant.field.since': 'Since',
	'assistant.field.place': 'Kept at',
	'assistant.field.value': 'Value',
	'assistant.field.author': 'Written by',
	'assistant.field.record': 'Which one',
	'assistant.field.logKind': 'Kind',
	'assistant.field.count': 'Count',
	'assistant.field.stockOccasion': 'For',
	// The line of a relationship on one of its two pages.
	'assistant.field.onPage': (p: { name: string }) => `On ${p.name}’s page`,
	'assistant.was': 'was',
	'assistant.keepValue': 'Keep',
	'assistant.fillIn': 'Fill this in',
	'assistant.occasionNone': 'None',
	'assistant.nobody': 'Nobody',
	'assistant.effect.given': (p: { name: string }) => `Appears under “Given” on ${p.name}’s page.`,
	'assistant.effect.surprise': (p: { name: string }) => `A surprise: hidden from ${p.name}.`,
	'assistant.effect.stillFound': (p: { name: string; former: string }) =>
		`${p.name} can still be found as “${p.former}”.`,
	'assistant.effect.livesWith.only': (p: { name: string; others: string; count: number }) =>
		`${p.others} ${p.count === 1 ? 'lives' : 'live'} there too and ${p.count === 1 ? 'stays' : 'stay'}; only ${p.name} moves out.`,
	'assistant.effect.livesWith.everyone': (p: { others: string }) => `Also changes for ${p.others}.`,
	'assistant.effect.bothPages': 'One relationship, shown on both pages.',
	'assistant.effect.timeLost': (p: { words: string }) =>
		`“${p.words}” is not saved: a relationship takes a whole day only.`,
	'assistant.effect.worksOut': (p: WorkedOutParams) =>
		`Stella already works out ${p.name} as ${p.role}${p.via ? `, through ${p.via}` : ''}.`,
	'assistant.effect.worksOutDiffers': (p: WorkedOutParams) =>
		`Doesn’t fit: Stella works out ${p.name} as ${p.role}${p.via ? `, through ${p.via}` : ''}. So this is not ticked.`,
	'assistant.none': 'none',
	'assistant.removed': 'removed',
	'assistant.job': 'Job or employer',
	'assistant.addFurther': 'Add as a further one',
	'assistant.scope.only': (p: { name: string }) => `Only ${p.name}`,
	'assistant.scope.everyone': 'Everyone living there',
	'assistant.choose': 'Choose',
	'assistant.chooseFirst': 'Choose which one is meant first.',
	'assistant.noLink': 'Stella knows no such relationship.',
	'assistant.needsNew': 'Add the new person first.',
	'assistant.noLastName': 'Add a last name.',
	'assistant.effect.unknownName': 'Nobody in Stella has this or a similar name.',
	'assistant.notMine': 'Only the person who wrote a note can remove it.',
	'assistant.noGiver': 'Pick who gives it.',
	'assistant.groupOfOne': 'A group gift is for two people or more.',
	'assistant.giver.us': 'Us',
	'assistant.giver.unseen': 'Someone',
	'assistant.badValue': 'The value is a whole number, without decimals.',
	'assistant.badCount': 'The count is a whole number from 1 to 99.',
	'assistant.chooseKind': 'Choose what kind of contact it was.',
	'assistant.stockOccasion.birthday': 'Birthday',
	'assistant.stockOccasion.christmas': 'Christmas',
	'assistant.stockOccasion.now': 'Now',
	'assistant.addInstead': 'Add it instead',
	'assistant.noRecord.gift': (p: NoRecordParams) =>
		`Stella finds no gift idea “${p.text}” for ${p.name}`,
	'assistant.noRecord.todo': (p: NoRecordParams) =>
		`Stella finds no to-do “${p.text}” for ${p.name}`,
	'assistant.noRecord.plan': (p: NoRecordParams) =>
		`Stella finds no outing “${p.text}” for ${p.name}`,
	'assistant.noRecord.note': (p: NoRecordParams) =>
		`Stella finds no note “${p.text}” for ${p.name}`,
	'assistant.noRecord.date': (p: NoRecordParams) =>
		`Stella finds no yearly date “${p.text}” for ${p.name}`,
	'assistant.noRecord.stock': (p: NoRecordParams) =>
		`Stella finds no “${p.text}” in the stock for ${p.name}`,
	'assistant.record.stage.gift.open': 'Idea',
	'assistant.record.stage.gift.bought': 'Bought',
	'assistant.record.stage.gift.done': 'Given',
	'assistant.record.stage.todo.open': 'Open',
	'assistant.record.stage.todo.done': 'Done',
	'assistant.record.stage.plan.open': 'Open',
	'assistant.record.stage.plan.done': 'Done',
	'assistant.record.stage.note.open': 'Note',
	'assistant.record.stage.date.open': 'Yearly date',
	'assistant.record.stage.stock.open': 'In stock',
	'assistant.record.noted': (p: { stage: string; on: string }) => `${p.stage} · noted ${p.on}`,
	'assistant.effect.fromIdea': (p: { on: string }) => `From the idea of ${p.on}.`,
	'assistant.gone': 'No longer on record – nothing to remove.',
	'assistant.sharedHome': 'Others may live at this address too. Remove it on the person’s page.',
	// The moment row: whom it goes with, or why it is not ticked.
	'assistant.moment.kept': (p: { also: boolean; names: string; open: string | null }) =>
		`The text is ${p.also ? 'also ' : ''}kept as a moment with ${p.names}${p.open ? `, and with ${p.open} once you have picked them` : ''}.`,
	'assistant.moment.onlyChanges': 'A correction only, so this is not ticked.',
	'assistant.moment.onlyRemovals': 'The text only removes something, so this is not ticked.',
	'assistant.moment.onlyRecords': 'The entry is its own record, so this is not ticked.',
	'assistant.moment.surpriseRead': (p: { names: string; count: number }) =>
		`${p.names} could read it and learn of the surprise.`,
	'assistant.moment.photosUnkept': 'Tick Keep the moment, or remove the photos.',
	'assistant.moment.noPerson': 'Mention someone to keep the moment.',
	'assistant.keepMoment': 'Keep the moment',
	// A birthday from an age alone.
	'assistant.bornIn': (p: { year: string }) => `born in ${p.year}`,
	// A given gift's day: the year chips and the field behind the calendar button.
	'assistant.year': 'Year',
	'assistant.pickDay': 'Pick another date',
	'assistant.keep': (p: { text: string }) => `Save: ${p.text}`,
	// A name the model could not place, or one that fits several people; nobody offered means the gift names no giver.
	'assistant.who': 'Who is meant?',
	'assistant.noneOfThese': 'None of these',
	'assistant.addAsNew': 'Add as a new person',
	'assistant.pickFirst': 'Pick who is meant first.',
	'assistant.findPerson': 'Find someone',
	'assistant.findOther': 'Find someone else',
	// A name with a typing slip Stella put right.
	'assistant.youWrote': (p: { name: string }) => `You wrote “${p.name}”`,
	'assistant.noMatch': 'Nobody by that name',
	'assistant.onRecord': 'Already on record – nothing to add.',
	// Ask's answer to a question in the one field (§2.28.8).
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
