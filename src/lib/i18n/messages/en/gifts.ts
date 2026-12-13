// Gifts: ideas, gifts given and gifts received, on the person page (docs/dev/02 §2.25).

export const gifts = {
	'gifts.title': 'Gifts',
	// The card as one line, with nothing noted yet (docs/dev/05 §5.5).
	'gifts.none': 'No gift ideas yet.',
	'gifts.addIdea': 'Idea',
	'gifts.addGiven': 'Given',
	'gifts.addReceived': 'Received',
	'gifts.menu': 'More for gifts',
	// The title of a gift made from a touchpoint that said nothing (docs/dev/02 §2.25.4).
	'gifts.untitled': 'Gift',

	'gifts.tabs.label': 'Gifts by kind',
	'gifts.tab.ideas': 'Ideas',
	'gifts.tab.given': 'Given',
	'gifts.tab.received': 'Received',
	'gifts.tab.gives': 'Gives',
	'gifts.gives.hint': (p: { name: string }) =>
		`What ${p.name} gives whom, and what was given before.`,
	'gifts.gives.add': (p: { name: string }) => `${p.name} gives…`,
	'gifts.gives.none': (p: { name: string }) => `${p.name} is not giving anything right now.`,
	'gifts.gives.for': (p: { name: string }) => `for ${p.name}`,
	'gifts.gives.earlier': 'Earlier',
	'gifts.gives.kept': (p: { name: string }) => `Kept from ${p.name}`,
	'gifts.gives.forWhom': 'For whom?',
	'gifts.gives.with': (p: { names: string }) => `together with ${p.names}`,
	'gifts.ideas.empty': (p: { name: string }) =>
		`Got an idea for ${p.name}? Note it here, and it is here when the day comes.`,
	'gifts.given.empty': 'Nothing given yet.',

	'gifts.form.ideaFor': (p: { name: string }) => `Idea for ${p.name}`,
	'gifts.form.givenTo': (p: { name: string }) => `Given to ${p.name}`,
	'gifts.form.receivedFrom': (p: { name: string }) => `Received from ${p.name}`,
	'gifts.form.what': 'What?',
	'gifts.form.whatPlaceholder': 'e.g. a cast-iron teapot',
	'gifts.form.more': 'Note or link',
	'gifts.form.note': 'Note',
	'gifts.form.notePlaceholder': 'Size, colour, where they saw it',
	'gifts.form.link': 'Link',
	'gifts.form.value': 'Value',
	'gifts.form.valuePlaceholder': 'What it costs',
	'gifts.form.on': 'On',
	'gifts.form.occasion': 'Occasion',
	'gifts.form.otherOccasion': 'Which occasion?',
	// Under the title while one typed looks like a gift already given (a hint, not a block).
	'gifts.form.alreadyGiven': (p: {
		title: string;
		day: string;
		occasion: string | null;
		giver: string | null;
	}) =>
		`Already given: “${p.title}” on ${p.day}${p.occasion ? ` (${p.occasion})` : ''}${p.giver ? `, ${p.giver}` : ''}.`,

	'gifts.occasion.birthday': 'Birthday',
	'gifts.occasion.christmas': 'Christmas',
	'gifts.occasion.anniversary': 'Anniversary',
	'gifts.occasion.other': 'Other…',

	'gifts.markGiven': 'Mark as given',
	// The row button opens the form; the form's submit says the whole thing.
	'gifts.markGiven.open': 'Mark as given…',
	'gifts.markGiven.title': (p: { title: string }) => `“${p.title}” given`,
	// Bought, waiting to be handed over (§2.25.9), and kept from the person it is for (§2.25.10).
	'gifts.bought': 'Bought',
	'gifts.bought.title': (p: { title: string }) => `“${p.title}” bought`,
	'gifts.notBought': 'Not bought yet',
	'gifts.notBought.title': (p: { title: string }) => `“${p.title}” back to the ideas`,
	'gifts.ready': 'Ready to give',
	// D17: the household hands it over itself (*Bought…*, asks where it waits), or someone else does (*Done*).
	'gifts.buy.open': 'Bought…',
	'gifts.buy.title': (p: { title: string; name: string }) => `“${p.title}” for ${p.name}, bought`,
	'gifts.buy.where': 'Where is it kept? (optional)',
	'gifts.buy.wherePlaceholder': 'e.g. attic, box 3',
	'gifts.buy.hint': 'Only those who see the gift see where it is kept.',
	'gifts.done': 'Done',
	'gifts.done.title': (p: { title: string }) => `“${p.title}” done`,
	'gifts.notDone': 'Not done yet',
	'gifts.storedAt': 'Where it is kept',
	// The card by occasion (§2.25.13).
	'gifts.byOccasion.none': 'Without an occasion',
	'gifts.byOccasion.tally': (p: { done: number; assigned: number; free: number }) =>
		`${p.done} done · ${p.assigned} assigned · ${p.free} free`,
	'gifts.free': 'still free',
	'gifts.ideas.allBought': (p: { name: string }) => `Everything for ${p.name} is bought.`,
	'gifts.surprise.choice': (p: { name: string }) => `Everyone but ${p.name}`,
	'gifts.surprise.inline': (p: { name: string }) => `hidden from ${p.name}`,
	// When an idea was noted, under its title.
	'gifts.addedOn': (p: { day: string }) => `Added ${p.day}`,
	'gifts.notedBy': (p: { name: string }) => `noted by ${p.name}`,
	'gifts.notedByYou': 'noted by you',
	'gifts.link': 'Link',
	'gifts.openLink': (p: { title: string }) => `Open the link for “${p.title}”`,
	'gifts.edit': (p: { title: string }) => `Edit “${p.title}”`,
	'gifts.remove': (p: { title: string }) => `Remove “${p.title}”`,
	'gifts.removed': 'Gift removed',

	// The household's list of every open idea (docs/dev/02 §2.25.6).
	'gifts.allIdeas': 'All gift ideas',
	'gifts.list.title': 'Gift ideas',
	'gifts.list.intro':
		'Every open idea in the household. Whoever’s birthday or Christmas comes next is on top.',
	'gifts.list.open': (p: { count: number }) => `${p.count} open`,
	'gifts.list.ideas': (p: { count: number }) => (p.count === 1 ? '1 idea' : `${p.count} ideas`),
	// Under the person's name: *Birthday in 12 days · 11 Nov*.
	'gifts.list.next': (p: { occasion: string; when: string; day: string }) =>
		`${p.occasion} ${p.when} · ${p.day}`,
	// The label stays put; `aria-pressed` says whether the waiting ideas are shown (§2.25.8).
	'gifts.list.waitingToggle': (p: { count: number }) =>
		p.count === 1 ? '1 idea for later' : `${p.count} ideas for later`,
	'gifts.list.allWaiting': 'Nothing due yet. Every idea waits for later.',
	// By person or by occasion (§2.25.6).
	'gifts.list.view': 'View',
	'gifts.list.view.person': 'By person',
	'gifts.list.view.occasion': 'By occasion',
	'gifts.list.occasionsEmpty': 'Nothing planned for an occasion yet.',
	'gifts.list.occasionsEmptyHint':
		'Give an idea a day or a giver on a person’s Gifts card, and it shows up here.',
	'gifts.list.empty': 'No open gift ideas.',
	'gifts.list.emptyHint': 'Note one on a person’s Gifts card, and it shows up here.',

	// Where a gift stands, as a search hit says it (docs/dev/02 §2.9).
	'gifts.state.idea': 'Idea',
	'gifts.state.bought': 'Bought',
	'gifts.state.given': (p: { day: string }) => `Given on ${p.day}`,
	'gifts.state.received': (p: { day: string }) => `Received on ${p.day}`,

	// One idea for several people (docs/dev/02 §2.25.11).
	'gifts.several.title': 'Gift idea for several',
	'gifts.several.menu': 'For several…',
	'gifts.several.who': 'For whom?',
	'gifts.several.search': 'Search a name…',
	'gifts.several.childrenOf': (p: { name: string }) => `Children of ${p.name}`,
	'gifts.several.siblingsOf': (p: { name: string }) => `Siblings of ${p.name}`,
	'gifts.several.preview': 'What it comes to for each',
	'gifts.several.include': (p: { name: string }) => `For ${p.name}`,
	'gifts.several.ageToday': 'Age today, about',
	'gifts.several.or': 'or',
	'gifts.several.enterBirthday': 'Enter birthday',
	'gifts.several.insteadLabel': 'instead:',
	'gifts.several.instead.birthday': (p: { day: string }) => `next birthday, ${p.day}`,
	'gifts.several.instead.christmas': (p: { year: string }) => `Christmas ${p.year}`,
	'gifts.several.instead.now': 'now',
	'gifts.several.own': 'own time',
	'gifts.several.reset': 'reset',
	'gifts.several.estimated': (p: { year: string; name: string }) =>
		`estimated: about ${p.year} — noted on ${p.name} when saved`,
	'gifts.several.for': (p: { chosen: number }) => `For ${p.chosen}`,
	'gifts.several.forOf': (p: { chosen: number; total: number }) => `For ${p.chosen} of ${p.total}`,
	'gifts.several.missing.needsBirthYear': (p: { names: string }) => `no birth year for ${p.names}`,
	'gifts.several.missing.tooOld': (p: { names: string }) => `too old: ${p.names}`,
	'gifts.several.missing.other': (p: { names: string }) => `does not fit: ${p.names}`,
	'gifts.several.noted': (p: { count: number }) => `Noted for ${p.count}`,
	'gifts.several.notedBut': (p: { count: number; names: string }) =>
		`Noted for ${p.count} · not ${p.names}`,

	// Who has it, of one idea several people get (docs/dev/02 §2.25.11).
	'gifts.group.alsoFor': (p: { names: string }) => `also for ${p.names}`,
	'gifts.group.edit': 'Change',
	'gifts.group.menu': 'More for this idea',
	'gifts.group.now': 'now',
	'gifts.group.dissolve': 'Go on one by one',
	'gifts.group.dissolveHint': 'the gifts stay, only “also for” goes',
	'gifts.group.removeOpen': (p: { count: number }) => `Remove all open (${p.count})`,
	'gifts.group.removeOpenHint': 'given ones stay, with undo',
	'gifts.group.removedOpen': (p: { count: number }) => `Removed for ${p.count}`,
	'gifts.group.given': (p: { day: string }) => `given ${p.day}`,
	'gifts.group.bought': 'bought',
	'gifts.group.openNow': 'open now',
	'gifts.group.ownWhen': 'own time',
	'gifts.group.ownTitle': 'own title',
	'gifts.group.rowMenu': (p: { name: string }) => `More for ${p.name}`,
	'gifts.group.openCard': (p: { name: string }) => `Open ${p.name}’s card`,
	'gifts.group.detach': 'Detach from the others',
	'gifts.group.detachHint': (p: { name: string }) => `stays an idea of its own for ${p.name}`,
	'gifts.group.removeFor': (p: { name: string }) => `Remove for ${p.name}`,
	'gifts.group.allHave': 'Everyone has it — only the story is left here.',
	'gifts.group.addPerson': 'Person',
	'gifts.group.boughtAll': (p: { count: number }) =>
		p.count ? `Bought for everyone (${p.count})` : 'Bought for everyone',
	'gifts.group.boughtFor': (p: { count: number }) => `Bought for ${p.count}`,
	'gifts.group.addIntro': (p: { rule: string }) =>
		`Who else should get it? Stella applies “${p.rule}”; title, note and link come along.`,
	'gifts.group.add': (p: { count: number }) => (p.count ? `Add (${p.count})` : 'Add'),
	'gifts.group.scope': 'Who does the change apply to?',
	'gifts.group.scopeAll': (p: { count: number }) => `For all open (${p.count})`,
	'gifts.group.scopeAllHint': (p: { names: string }) =>
		`${p.names} — what was given stays as it was given`,
	'gifts.group.scopeOne': (p: { name: string }) => `Only for ${p.name}`,
	'gifts.group.scopeOneHint': 'the others keep title and time',
	'gifts.group.keeps': 'keeps its time',
	'gifts.group.changedAll': (p: { count: number }) => `Changed for ${p.count} open`,
	'gifts.group.changedOne': (p: { name: string }) => `Changed only for ${p.name}`,

	// In the story (docs/dev/02 §2.23): what happened on the day.
	'gifts.story.given': 'Given',
	'gifts.story.received': 'Received',
	// Somebody other than the household gave it: the from-phrase is the row's, "from Sandra".
	'gifts.story.receivedFrom': (p: { from: string }) => `Received ${p.from}`,
	'gifts.giver.gives.person': (p: { name: string }) => `${p.name} is giving it`,
	'gifts.giver.gives.household': 'We are giving it',
	'gifts.giver.gives.unseen': 'taken',
	'gifts.giver.gave.person': (p: { name: string }) => `from ${p.name}`,
	'gifts.giver.gave.household': 'from us',
	'gifts.giver.gave.unseen': 'from someone else',
	'gifts.giver.gives.several': (p: { names: string }) => `${p.names} are giving it`,
	'gifts.giver.gave.several': (p: { names: string }) => `from ${p.names}`,
	'gifts.giver.part.gives.household': 'We',
	'gifts.giver.part.gives.unseen': 'someone else',
	'gifts.giver.part.gave.household': 'us',
	'gifts.giver.part.gave.unseen': 'someone else',
	'gifts.giver.and': (p: { head: string; last: string }) => `${p.head} and ${p.last}`,
	'gifts.giver.who': 'Who is giving it?',
	'gifts.giver.we': 'Us',
	'gifts.giver.me': 'Me',
	'gifts.giver.search': 'Someone else…',
	'gifts.giver.find': 'Search a person…',
	'gifts.giver.searchMore': 'Add another person…',
	'gifts.giver.together':
		'Given together; the gift stays as a reminder on each giver’s card, under Gives.',
	'gifts.giver.line.us': 'From us',
	'gifts.giver.line.me': 'From me',
	'gifts.giver.line.named': (p: { names: string }) => `From ${p.names}`,
	'gifts.giver.line.default': 'Default',
	'gifts.giver.line.change': 'Change',
	'gifts.giver.line.reset': 'Back to default',
	'gifts.giver.line.optional': 'Optional; several can give together.',
	'gifts.form.from': 'From',
	'gifts.assign.open': 'Assign…',
	'gifts.assign.change': 'Change giver',
	'gifts.assign.title': (p: { title: string }) => `Who is giving “${p.title}”?`,
	'gifts.assign.replaces': (p: { name: string }) => `Already with ${p.name} – this replaces it.`,
	'gifts.assign.occasion': 'For which occasion?',
	'gifts.assign.keep': (p: { name: string }) => `Keep it from ${p.name}`,
	'gifts.assign.free': 'Free again',
	'gifts.assign.save': 'Assign',
	// *Für jemand anderen…* (D22): a bought present goes to someone else instead.
	'gifts.move.open': 'For someone else…',
	'gifts.move.title': (p: { title: string }) => `Who gets “${p.title}” instead?`,
	'gifts.move.who': 'For',
	'gifts.move.hint': 'It stays bought, in the same place, with the same giver.',
	'gifts.move.save': 'Pass on',

	// *Record given…* (docs/dev/02 §2.25.14): what was given at a passed occasion, several at once.
	'gifts.record.open': 'Record given…',
	'gifts.record.menu': 'Record several…',
	'gifts.record.menuHint': (p: { name: string }) => `What ${p.name} got at an occasion, at once`,
	'gifts.record.title': 'Record gifts',
	'gifts.record.titleFor': (p: { name: string }) => `Record gifts for ${p.name}`,
	'gifts.record.intro':
		'What was given at an occasion, all at once. It then stands in the same story as everything else.',
	'gifts.record.occasion': 'Occasion',
	'gifts.record.otherDay': 'Another day…',
	'gifts.record.day': 'Day',
	'gifts.record.on': (p: { day: string }) => `On ${p.day}.`,
	'gifts.record.planned': 'Planned for this occasion',
	'gifts.record.plannedFor': (p: { name: string }) => `for ${p.name}`,
	'gifts.record.wasGiven': (p: { title: string }) => `“${p.title}” was given`,
	'gifts.record.also': 'Also given',
	'gifts.record.what': 'What was given?',
	'gifts.record.whatPlaceholder': 'What?',
	'gifts.record.for': 'For',
	'gifts.record.forUs': 'Us (household)',
	'gifts.record.forSearch': 'Whom?',
	'gifts.record.needGiver': 'A gift to “Us” needs a person under “From”.',
	'gifts.record.becomesReceived': (p: { name: string }) => `Noted on ${p.name} under “Received”.`,
	'gifts.record.addRow': 'Row',
	'gifts.record.save': (p: { count: number }) => `Record ${p.count}`,
	'gifts.record.done': (p: { count: number; occasion: string }) =>
		`${p.count} ${p.count === 1 ? 'gift' : 'gifts'} recorded for ${p.occasion}`,
	'gifts.record.over': (p: { occasion: string }) => `${p.occasion} is over.`,
	'gifts.record.overLink': 'Record what was given…'
};

/** The key set every translation of this area has to provide. */
export type GiftsMessages = typeof gifts;
