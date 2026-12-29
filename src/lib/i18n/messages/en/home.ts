// A stream line is split into the words around its name links, so each language keeps its own word order.

export const home = {
	'home.title': 'Home · Stella',
	'home.heading': 'What happened?',
	'home.intro':
		'Write down what happened — the whole household sees it, unless you keep it private.',
	'home.you': 'You',
	'home.momentSaved': 'Moment saved',
	'home.momentSaved.show': 'Show',
	'home.momentChanged': 'Changes saved',
	'home.momentKept': 'Kept on this device. It is sent when you are back online.',
	'home.atAGlance': 'At a glance',
	'home.comingUp': 'Coming up',
	'home.thisWeek': 'This week',
	'home.everythingAhead': 'Everything ahead',
	'home.nothingDue': 'Nothing is due this week',
	// Christmas under *This week* (docs/dev/features/2.25-gifts.md §2.25.5).
	'home.christmas': (p: { when: string }) => `Christmas · ${p.when}`,
	'home.occasion.noIdeas': 'No gift ideas yet',
	'home.occasion.ready': (p: { ready: number; people: number }) =>
		`${p.ready} of ${p.people} ${p.people === 1 ? 'gift' : 'gifts'} ready`,
	'home.occasion.readyToBuy': (p: { ready: number; people: number; count: number }) =>
		`${p.ready} of ${p.people} ${p.people === 1 ? 'gift' : 'gifts'} ready · ${p.count} still to buy`,
	'home.occasion.chipToBuy': (p: { count: number }) => `${p.count} to buy`,
	'home.occasion.chipReady': 'Ready',
	'home.nextUp': (p: { what: string; when: string }) => `Next: ${p.what}, ${p.when}`,
	'home.giftIdeasNothingBought': (p: { count: number }) =>
		p.count === 1 ? '1 idea, nothing bought' : `${p.count} ideas, nothing bought`,
	'home.giftNothingYet': 'Nothing yet',
	'home.noGift': 'No gift',
	'home.writeMoment': 'Write a moment',
	// *Not again* on a *Coming up* entry mutes the date for good (docs/dev/02 §2.13.3).
	'home.muteDate': 'Hide for good',
	'home.muteDateFor': (p: { name: string; occasion: string }) =>
		`Never show ${p.name} ${p.occasion} on Home again`,
	'home.dateMuted': (p: { name: string }) => `Hidden for good: ${p.name}`,
	// A person in *Coming up* with open gift ideas (docs/dev/02 §2.13.3): links to their Gifts card.
	'home.giftIdeas': (p: { count: number }) => (p.count === 1 ? '1 idea' : `${p.count} ideas`),
	'home.giftIdeasFor': (p: { count: number; name: string }) =>
		p.count === 1 ? `1 gift idea for ${p.name}` : `${p.count} gift ideas for ${p.name}`,
	// What is bought and waiting to be handed over (docs/dev/02 §2.25.9).
	'home.ready': (p: { titles: string }) => `Ready: ${p.titles}`,
	'home.plan': 'Outing',
	'home.planWith': (p: { name: string }) => `Outing with ${p.name}`,
	'home.planInMonth': (p: { month: string }) => `in ${p.month}`,
	'home.planBooked': (p: { titles: string }) => `booked: ${p.titles}`,
	'home.planIdeas': (p: { count: number }) =>
		p.count === 1 ? '1 idea together' : `${p.count} ideas together`,
	'home.planIdeasFor': (p: { count: number; name: string }) =>
		p.count === 1 ? `1 outing idea with ${p.name}` : `${p.count} outing ideas with ${p.name}`,
	'home.planAsk': 'Done? Still on?',
	'home.planAsk.group': (p: { title: string }) => `Did “${p.title}” happen?`,
	'home.planAsk.done': 'Done',
	'home.planAsk.nextYear': 'Next year',
	'home.planAsk.undated': 'Keep without a date',
	'home.planAsk.remove': 'Delete',
	'home.showAll': (p: { count: number }) => `Show all ${p.count}`,
	'home.outbox.label': 'Not sent yet',
	'home.outbox.notSent': 'Not sent yet',
	'home.outbox.editing': 'Being edited',
	'home.outbox.sending': 'Sending…',
	'home.outbox.couldNotSend': 'Could not send',
	'home.outbox.stuck': 'Stuck',
	'home.outbox.stuckEditable':
		'Stella could not save this, even after several tries. Edit it to try again, or discard it.',
	'home.outbox.stuckDiscardOnly':
		'Stella could not save this, even after several tries. Discard it and add it again.',
	'home.outbox.stuckPhotos':
		'Stella could not save the photos, even after several tries; the rest is saved. Discard them here and add them again.',
	'home.outbox.callChangeLost':
		'Your change was not saved: the entry was no longer open for editing and goes to Stella as it was. Your text is still here. Log it as a new entry, or cancel.',
	'home.outbox.noteChangeLost':
		'Your change was not saved: the note was no longer open for editing and goes to Stella as it was. Your text is still here. Add it as a new note, or cancel.',
	'home.outbox.edit': 'Edit',
	'home.outbox.discard': 'Discard',
	'home.outbox.discardQuestion': 'This device holds the only copy.',
	'home.outbox.discardConfirm': 'Discard for good',
	'home.outbox.discardTooLate': 'This is being sent right now and can no longer be discarded here.',
	'home.outbox.discardGone':
		'This is no longer kept on this device. It may have been sent already.',
	'home.outbox.photosWaiting': 'Photos not sent yet',
	'home.outbox.sendingPhotos': 'Sending photos…',
	'home.outbox.photoRefused': 'Could not send a photo',
	'home.outbox.photoTooLarge':
		'Too large for this Stella server. Whoever runs it can raise BODY_SIZE_LIMIT.',
	// An edit made after a send went unanswered, when Stella turns out to have the first version.
	'home.outbox.earlierVersion':
		'Stella already had this from before your change. Edit and save to replace it with your change, or discard it.',
	'home.outbox.photoCount': (p: { count: number }) =>
		p.count === 1 ? '1 photo' : `${p.count} photos`,
	'home.outbox.noteOn': (p: { name: string }) => `· note on ${p.name}`,
	'home.outbox.discardNamed': (p: { name: string }) => `Discard “${p.name}”`,
	'home.outbox.tagOn': (p: { name: string }) => `· tag on ${p.name}`,
	'home.outbox.circleFor': (p: { name: string }) => `· circle for ${p.name}`,
	'home.outbox.link': '· relationship',
	'home.outbox.newPerson': '· new person',
	'home.outbox.journalOf': (p: { name: string }) => `· journal of ${p.name}`,
	'home.outbox.contactFor': (p: { name: string }) => `· contact detail for ${p.name}`,
	'home.outbox.dateFor': (p: { name: string }) => `· date for ${p.name}`,
	'home.outbox.photosOf': (p: { name: string }) => `· photos of ${p.name}`,
	'home.outbox.photosFor': (p: { name: string }) => `· photos for ${p.name}`,
	'home.outbox.giftFor': (p: { name: string }) => `· gift for ${p.name}`,
	'home.outbox.stock': '· into the gift stock',
	'home.outbox.todoFor': (p: { name: string }) => `· to-do for ${p.name}`,
	// A tick kept on the device; it names the to-do, since the tick says nothing else.
	'home.outbox.todoDone': '· to-do ticked',
	'home.outbox.planFor': (p: { name: string }) => `· outing with ${p.name}`,
	'home.outbox.planDone': '· outing done',
	'home.outbox.planBooked': '· outing booked',
	// The first-run card (docs/dev/02 §2.22.3).
	'home.welcome.label': 'Getting started',
	'home.welcome.title': 'Welcome to Stella',
	'home.welcome.intro':
		'Stella keeps the people in your life, what happens with them and how they are connected. Three ways to begin:',
	'home.welcome.self.title': 'Start with yourself',
	'home.welcome.self.hint':
		'Add your own record. The map opens on you, and everyone you add can be linked to you.',
	'home.welcome.import.title': 'Coming from Monica?',
	'home.welcome.import.hint': 'Bring your people, notes and relationships over in one go.',
	'home.welcome.add.title': 'Add someone',
	'home.welcome.add.hint': 'A name is all it takes; the rest can come later.',
	'home.welcome.done': 'Done',
	'home.empty.title': 'Nothing written yet',
	'home.empty.hint':
		'Write the first moment above and mention someone with @ — that is all it takes.',
	'home.link.question': (p: { a: string; b: string }) => `Link ${p.a} and ${p.b}?`,
	'home.link.hint': 'They appear together in that moment. Pick how they are related.',
	'home.link.confirm': 'Link',
	'home.link.notNow': 'Not now',
	// Further pages of the stream (docs/dev/02 §2.22.2).
	'home.stream.more': 'Show older',
	'home.stream.loading': 'Loading older entries…',
	'home.stream.end': 'That is everything',
	'home.entryForDay': (p: { day: string }) => `for ${p.day}`,
	'home.stream.openMoment': 'Open this moment',
	'home.stream.wroteIn': (p: { actor: string; self: boolean; owner: string }) =>
		`${p.actor} wrote in ${p.owner}’s journal`,
	'home.stream.wroteAbout': (p: { actor: string; self: boolean; names: string }) =>
		`${p.actor} wrote about ${p.names}`,
	'home.stream.added': (p: { actor: string; self: boolean; person: string }) =>
		`${p.actor} added ${p.person}`,
	'home.stream.newPerson': 'New person',
	'home.stream.logged': (p: { actor: string; self: boolean; kind: string; person: string }) =>
		`${p.actor} logged ${p.kind} with ${p.person}`,
	// The activity log's lines about people still here, said in the reader's language (docs/dev/02 §2.11).
	'home.stream.lastNames': (p: { actor: string; self: boolean; name: string; count: number }) =>
		`${p.actor} set the last name ${p.name} on ${p.count === 1 ? '1 person' : `${p.count} people`}`,
	'home.stream.renamed': (p: { actor: string; self: boolean; from: string; to: string }) =>
		`${p.actor} renamed ${p.from} to ${p.to}`,
	'home.stream.nameEdited': (p: { actor: string; self: boolean; person: string }) =>
		`${p.actor} edited the name of ${p.person}`,
	'home.stream.memberRemoved': (p: { actor: string; self: boolean; name: string }) =>
		`${p.actor} removed ${p.name} from the household`,
	'home.stream.memberRestored': (p: { actor: string; self: boolean; name: string }) =>
		`${p.actor} restored ${p.name} to the household`,
	// The circle is gone, so its name links nowhere.
	'home.stream.circleDeleted': (p: { actor: string; self: boolean; name: string }) =>
		`${p.actor} removed the circle ${p.name}`,
	// A record someone else removed: its author reads "your note"; nothing of its text (§2.11).
	'home.stream.removedNote': (p: {
		actor: string;
		self: boolean;
		yours: boolean;
		author: string;
		person: string;
	}) => `${p.actor} removed ${p.yours ? 'your' : `${p.author}’s`} note on ${p.person}`,
	'home.stream.removedEntry': (p: {
		actor: string;
		self: boolean;
		yours: boolean;
		author: string;
		person: string;
	}) => `${p.actor} removed ${p.yours ? 'your' : `${p.author}’s`} journal entry on ${p.person}`,
	'home.stream.removedTouchpoint': (p: {
		actor: string;
		self: boolean;
		yours: boolean;
		author: string;
		person: string;
	}) => `${p.actor} removed ${p.yours ? 'your' : `${p.author}’s`} touchpoint with ${p.person}`,
	'home.stream.removedPhoto': (p: {
		actor: string;
		self: boolean;
		yours: boolean;
		author: string;
		person: string;
	}) => `${p.actor} removed ${p.yours ? 'your' : `${p.author}’s`} photo of ${p.person}`,
	'home.stream.linked': (p: {
		actor: string;
		self: boolean;
		from: string;
		relation: string;
		to: string;
	}) => `${p.actor} linked ${p.from} → ${p.relation} ${p.to}`,
	'home.stream.relationship': 'Relationship',
	'home.stream.linkedMany': (p: { actor: string; self: boolean; count: number }) =>
		`${p.actor} linked ${p.count} relationships`,
	'home.stream.addedMany': (p: { actor: string; self: boolean; count: number }) =>
		`${p.actor} added ${p.count} people`,
	'home.stream.showRun': 'Show them',
	'home.stream.hideRun': 'Hide',
	'home.stream.addedPhotoTo': (p: {
		actor: string;
		self: boolean;
		circle: string;
		count: number;
	}) => `${p.actor} added ${p.count === 1 ? 'a photo' : `${p.count} photos`} to ${p.circle}`,
	'home.filter.label': 'Filter the stream',
	'home.filter.kind': 'What',
	'home.filter.member': 'Who',
	'home.filter.tag': 'Tags',
	'home.filter.kind.all': 'Everything',
	'home.filter.kind.moment': 'Moments',
	'home.filter.kind.interaction': 'Calls & visits',
	'home.filter.kind.relationship': 'Relationships',
	'home.filter.kind.person': 'New people',
	'home.filter.kind.circlePhoto': 'Circle photos',
	'home.filter.kind.notice': 'Notices',
	'home.filter.member.all': 'Everyone',
	'home.filter.empty.title': 'Nothing here',
	'home.filter.empty.hint': 'Nothing in the stream matches this filter yet.',
	'home.filter.clear': 'Show everything',
	'home.filter.pill': 'Filter',
	'home.filter.pillLabel': (p: { count: number }) =>
		p.count === 0 ? 'Filter the stream' : `Filter the stream, ${p.count} active`,
	'home.filter.remove': (p: { name: string }) => `Remove the filter ${p.name}`,
	'home.filter.done': 'Done',
	'home.today': 'Today',
	'home.yesterday': 'Yesterday',

	'composer.saveForLater': 'Save for later',
	'composer.couldNotKeep': 'This device could not keep the moment. The text is still here.',
	'composer.alreadySending':
		'This moment is being sent right now and can no longer be edited here.',
	'composer.placeholder': 'Met someone? Type it here, then say who it is about',
	'composer.label': 'What happened?',
	'composer.placeholderAbout': (p: { name: string }) => `What happened with ${p.name}?`,
	'composer.anchorGoesTo': (p: { name: string }) => `· goes to ${p.name}’s journal`,
	'composer.mentionsSomeoneElse': '@ mentions someone else',
	'composer.goesToJournals': (p: { count: number }) => `· goes to ${p.count} journals`,
	'composer.offerNames': (p: { names: readonly string[] }) =>
		p.names.length < 2
			? (p.names[0] ?? '')
			: `${p.names.slice(0, -1).join(', ')} & ${p.names.at(-1)}`,
	'composer.offerLiveWith': (p: { count: number; name: string }) =>
		`· ${p.count === 1 ? 'lives' : 'live'} with ${p.name}`,
	'composer.offerTake': (p: { names: string }) => `Add ${p.names} to the moment`,
	'composer.privateOnly': (p: { names: string }) => `${p.names} only in a private moment`,
	'composer.addSubject': 'Person',
	'composer.addSubjectLabel': 'Add someone this moment is about',
	'composer.findPerson': 'Find a person…',
	'composer.about': 'About',
	'composer.aboutQuestion': 'Who is it about?',
	'composer.aboutType': 'Type a name…',
	'composer.aboutInText': 'In your text:',
	'composer.aboutRecent': 'Recently opened',
	'composer.aboutNoMatch': 'Nobody matches.',
	'composer.aboutAddNew': 'Add as a new person',
	'composer.aboutNobody': 'nobody yet',
	'composer.suggestPerson': (p: { name: string }) => `Add ${p.name} to the moment`,
	'composer.subjects': 'People in this moment',
	'composer.unfitSubject': (p: { name: string }) =>
		`${p.name} is private to you — make the moment private, or take ${p.name} out`,
	'composer.discarded': 'Moment discarded',
	'composer.people': 'People',
	'composer.tags': 'Tags',
	'composer.newTag': 'new tag',
	'composer.newTagShort': 'new',
	'composer.tagsLine': 'Tags',
	'composer.tagsHint': 'Add a #tag to find this moment by topic later',
	'composer.justCreated': 'just created',
	'composer.create': (p: { name: string }) => `Create “${p.name}”`,
	'composer.createAnother': (p: { name: string }) => `Create another “${p.name}”`,
	'composer.addPerson': 'Add to the moment',
	'composer.newPerson': 'new person',
	'composer.addPhotos': 'Add photos',
	'composer.dayToday': 'Today',
	'composer.dayYesterday': 'Yesterday',
	'composer.dayOther': 'Another day…',
	'composer.dayOf': (p: { day: string }) => `Day: ${p.day}`,
	'composer.goesToJournal': (p: { name: string }) => `Goes to ${p.name}’s journal`,
	'composer.goesToJournalAlso': (p: { name: string; count: number }) =>
		`Goes to ${p.name}’s journal, also mentions ${p.count}`,
	'composer.needText': 'Write what happened first',
	'composer.saveFailed': 'Could not save. Try standard JPEG or PNG images.',
	'composer.shareWithHousehold': 'Share with household',
	// The short forms under the write field (docs/dev/02 §2.22.1).
	'home.forms.or': 'Or use a form:',
	'home.forms.gift': 'Gift idea',
	'home.forms.todo': 'To-do',
	'home.forms.forWhom': 'For whom',
	'home.forms.aboutWhom': 'About whom',
	'home.forms.choosePerson': 'Choose a person',
	'home.forms.what': 'What?',
	'home.forms.whatPlaceholder': 'e.g. a cast-iron teapot',
	'home.forms.forWhen': 'For when?',
	'home.forms.anyTime': 'Any time',
	'home.forms.birthday': 'Birthday',
	'home.forms.christmas': 'Christmas',
	'home.forms.todoWhat': 'What is to do?',
	'home.forms.todoPlaceholder': 'e.g. give back the book',
	'home.forms.byWhen': 'By when?',
	'home.forms.today': 'Today',
	'home.forms.tomorrow': 'Tomorrow',
	'home.forms.week': 'Within a week',
	'home.forms.noDay': 'No day',
	'home.forms.saveIdea': 'Save idea',
	'home.forms.saveTodo': 'Save to-do',
	'home.forms.needPersonGift': 'Choose who the idea is for.',
	'home.forms.needPersonTodo': 'Choose who the to-do is about.',
	'home.forms.needIdea': 'Say what the idea is.',
	'home.forms.needTodo': 'Say what is to do.',
	'home.forms.open': 'Open',
	'home.forms.offline': 'This form needs a connection. What you typed stays here.',
	'home.forms.person': 'New person',
	'home.forms.personLead': 'A first name plus a last name or a short line is enough.',
	'home.forms.firstName': 'First name',
	'home.forms.lastName': 'Last name',
	'home.forms.about': 'One line about them',
	'home.forms.aboutOptional': 'One line about them (optional)',
	'home.forms.aboutPlaceholder': 'e.g. a neighbour, met at the lake',
	'home.forms.addPerson': 'Add person',
	'home.forms.needFirstName': 'A first name is needed.',
	'home.forms.personAdded': (p: { name: string }) => `Added: ${p.name}`,
	'home.forms.textNotSaved': 'The text you typed above is not saved by this.'
};

/** The key set every translation of this area has to provide. */
export type HomeMessages = typeof home;
