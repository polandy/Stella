// Full search across people, notes, gifts, to-dos, outings and moments (docs/dev/02 §2.9), and the graph screen.

export const search = {
	'search.title': 'Search',
	'search.placeholder': 'Search people, notes, gifts, to-dos and moments…',
	'search.noResults': (p: { query: string }) => `No results for “${p.query}”.`,
	'search.noResultsHint':
		'Nobody by that name, and no note, gift, to-do or moment that says it. If they are new, add them.',
	'search.prompt':
		'Type to search across people, notes, gifts, to-dos and moments — or a #tag for the moments carrying it.',
	'search.people': 'People',
	'search.notes': 'Notes',
	'search.noteOn': (p: { name: string }) => `on ${p.name}`,
	'search.gifts': 'Gifts',
	'search.giftFor': (p: { name: string }) => `for ${p.name}`,
	'search.stock': 'Gift stock',
	'search.todos': 'To-dos',
	'search.todoFor': (p: { name: string }) => `for ${p.name}`,
	// A done one stays findable, marked as done (docs/dev/02 §2.9).
	'search.todoDone': 'done',
	'search.plans': 'Outings',
	'search.planWith': (p: { name: string }) => `with ${p.name}`,
	'search.planDone': 'done',
	'search.moments': 'Moments',
	'search.momentOn': (p: { date: string; name: string }) => `${p.date} · on ${p.name}`,
	// A `#tag` query finds the moments carrying the tag and nothing else (docs/dev/02 §2.20.2).
	'search.tagNone': (p: { tag: string }) => `No moment carries #${p.tag}.`,
	'search.tagNoneHint':
		'A tag lives in the text of a moment: write #word into one, and it is found here.',
	// The finder's hits under the people (docs/dev/02 §2.9).
	'search.quick.giftLine': (p: { name: string; state: string }) =>
		`Gift for ${p.name} · ${p.state}`,
	'search.quick.todoLine': (p: { name: string }) => `To-do · ${p.name}`,
	'search.tagAll': (p: { count: number; tag: string }) =>
		p.count === 1 ? `The moment with #${p.tag}` : `All ${p.count} moments with #${p.tag}`,
	'graph.title': 'Map · Stella',
	'graph.hint': 'Click to focus · click again to expand · trace a connection path',
	'graph.empty.title': 'Nothing to explore yet',
	'graph.empty.hint':
		'The map draws itself from people and how they are connected. Add someone to begin.',
	'graph.find': 'Find a person',
	'graph.findPlaceholder': 'Find a person…',
	'graph.filter': 'Filter',
	'graph.filter.summary': (p: { shown: number; total: number; formerHidden: boolean }) =>
		`Filter: ${p.shown} of ${p.total} kinds of line shown${p.formerHidden ? ', former links hidden' : ''}`,
	'graph.filter.circles': 'Circles',
	'graph.filter.kinship': 'Kinship',
	'graph.views': 'Saved views',
	'graph.views.save': 'Save this view…',
	'graph.views.name': 'Name of the view',
	'graph.views.namePlaceholder': 'e.g. Family only',
	'graph.views.confirm': 'Save',
	'graph.views.replaces': (p: { name: string }) => `Replaces “${p.name}”`,
	'graph.views.delete': (p: { name: string }) => `Delete the view “${p.name}”`,
	'graph.connectionPath': 'Connection path',
	'graph.labels': 'Labels',
	'graph.labels.hint': 'Name every line with its relationship',
	'graph.labels.tooMany': (p: { count: number }) =>
		`Paused while more than ${p.count} lines are shown — point at a line or select someone to read theirs`,
	'graph.labels.inTree':
		'Off at first in the tree, where each person’s role stands under their name — switch on to name the lines too',
	'graph.density': 'Spacing',
	'graph.density.compact': 'Compact',
	'graph.density.comfortable': 'Comfortable',
	'graph.density.spacious': 'Spacious',
	'graph.allKinship': 'All kinship lines',
	'graph.allKinship.hint': 'Also the ones the entered links already explain',
	'graph.parentKinds': 'Parent kinds',
	'graph.formerLinks': 'Former links',
	'graph.formerLinks.hint': 'Ties that have ended, such as an ex-partner, drawn dashed',
	'graph.gaps': 'Show gaps',
	'graph.gaps.hint': 'A plus over everybody up the line whose parent is missing',
	'graph.former': (p: { words: string }) => `${p.words} · former`,
	'graph.widowed': (p: { words: string }) => `${p.words} · widowed`,
	'graph.groupByRole': 'Group by role',
	'graph.groupByRole.hint':
		'Everyone with the same role in a circle stands in one group, on one line to the circle',
	'graph.innerLinks': 'Links within groups',
	'graph.innerLinks.hint': 'Show family, friends and colleagues among the people of a group',
	'graph.group.label': (p: { role: string; count: number }) => `${p.role} · ${p.count}`,
	'graph.bundle.count': (p: { count: number }) => `${p.count} links`,
	'graph.arrange.current': (p: { name: string }) => `Arrange: ${p.name}`,
	'graph.arrange.force': 'Free',
	'graph.arrange.force.hint': 'Let the connections pull the map into shape',
	'graph.arrange.tree': 'Tree',
	'graph.arrange.tree.hint': 'One row per generation, the oldest at the top',
	'graph.tree.around': (p: { name: string }) => `Around ${p.name}`,
	'graph.tree.aroundYou': 'Around you',
	'graph.tree.centre': (p: { name: string }) => `Centre: ${p.name}`,
	'graph.tree.label': (p: { name: string }) => `Family tree around ${p.name}`,
	'graph.tree.hint':
		'Tap a person to open them. Solid lines join parents and children, dashed lines partners.',
	'graph.tree.alone': (p: { name: string }) => `No family is on record for ${p.name} yet.`,
	'graph.tree.addRelationship': 'Add a relationship',
	'graph.tree.outside': 'Outside the family',
	'graph.tree.openFull': 'Open the full map',
	'graph.tree.back': 'Family tree',
	'graph.tree.node': (p: { name: string; role: string }) => `${p.name}, ${p.role}`,
	'graph.tree.outsideFamily': 'Outside the family',
	// At the edge of the framed tree: how many stand off screen that way; a tap pans there.
	'graph.tree.offScreen': (p: { count: number }) => `${p.count} more`,
	'graph.tree.offScreenLeft': (p: { count: number }) =>
		p.count === 1 ? 'Show 1 more person to the left' : `Show ${p.count} more people to the left`,
	'graph.tree.offScreenRight': (p: { count: number }) =>
		p.count === 1 ? 'Show 1 more person to the right' : `Show ${p.count} more people to the right`,
	// Under somebody on the shelf: what they are to the person they hang off.
	'graph.tree.tieOf': (p: { role: string; name: string }) => `${p.role} of ${p.name}`,
	// A household's own type, by its own words ("Godparent of") and the person.
	'graph.tree.ownWords': (p: { words: string; name: string }) => `${p.words} ${p.name}`,
	'graph.tree.namePair': (p: { first: string; second: string }) => `${p.first}, ${p.second}`,
	'graph.tree.andMore': (p: { text: string; count: number }) => `${p.text} +${p.count}`,
	// A slot for a missing parent in the tree (docs/dev/02 §2.7): what tapping it adds.
	'graph.tree.addParent': (p: { name: string }) => `Add a parent of ${p.name}`,
	'graph.tree.addOtherParent': (p: { name: string }) => `Add ${p.name}’s other parent`,
	// Over cousins entered with no aunt or uncle between: the gap, and what tapping it adds.
	'graph.tree.auntUncleGap': '+ Aunt/uncle?',
	'graph.tree.addAuntUncle': (p: { name: string }) =>
		`Add an aunt or uncle — a parent of ${p.name}`,
	'graph.arrange.circles': 'By circle',
	'graph.arrange.circles.hint': 'Each circle with its members around it',
	'graph.loading': 'Loading the map…',
	// Walking the map from the keyboard (docs/dev/05 §5.8).
	'graph.canvas': 'Relationship map',
	'graph.keyboard.hint':
		'Arrow keys move between people. Enter selects, and pressed again opens up their connections. Home goes back to the selected person or the centre, Escape lets go.',
	'graph.keyboard.selected': (p: { name: string }) => `${p.name}, selected`,
	'graph.keyboard.button': (p: { name: string }) => `${p.name}, button`,
	'graph.keyboard.more': (p: { name: string; count: number }) =>
		`${p.name}, ${p.count} more to open up`,
	'graph.path.none': 'No connection found between those two.',
	'graph.path.pickSecond': 'Now pick the second person…',
	'graph.path.pickTwo': 'Pick two people to trace how they’re connected.',
	'graph.peek.sharedContext': 'Shared context',
	'graph.peek.person': 'Person',
	'graph.peek.deceased': 'deceased',
	'graph.peek.rolesToOpen': 'Roles to open up',
	'graph.peek.expand': 'Expand connections',
	'graph.peek.openProfile': 'Open profile',
	'graph.peek.openCircle': 'Open the circle',
	// The phone's one-row strip has room for a word each (docs/dev/05 §5.8).
	'graph.peek.expandShort': 'Expand',
	'graph.peek.openProfileShort': 'Profile',
	'graph.peek.openCircleShort': 'Circle',
	'graph.peek.roleGroup': 'Role in the circle',
	'graph.peek.inCircle': (p: { name: string }) => `in ${p.name}`,
	'graph.peek.showIndividually': 'Show individually',
	'graph.peek.tip':
		'Tip: click a selected node to expand it, or use the connection path to see how two people are linked.',
	// The way into the whole household, offered wherever a map stops (docs/dev/05 §5.5, §5.8).
	'graph.openInGraph': 'Open in the map',
	'graph.backToPerson': (p: { name: string }) => `Back to ${p.name}`,
	'graph.backToCircle': (p: { name: string }) => `Back to the ${p.name} circle`,
	'graph.peek.tipCompact': 'Tip: tap a selected person again to open up their own connections.',
	'graph.peek.edgeOfMap': 'This is as far as this map goes. The full map carries the rest.',
	'graph.peek.allShown': 'Everything linked here is already on the map.',
	// A centre with no links at all (docs/dev/02 §2.7): an invitation instead of a lone dot.
	'graph.alone.title': (p: { name: string }) => `${p.name} is not linked to anyone yet`,
	'graph.alone.hint':
		'Add a parent, a partner, a friend or a colleague, and the map grows from there.',
	'graph.alone.add': 'Add a relationship',
	'graph.aloneCircle.title': (p: { name: string }) => `Nobody is in ${p.name} yet`,
	'graph.aloneCircle.hint': 'Add the people who share this circle, and the map grows from there.',
	'graph.onPerson.label': (p: { name: string }) => `The people around ${p.name}`,
	// Grown inside the People card, not full screen (that is `graph.fullscreen.enter`).
	'graph.onPerson.enlarge': 'Enlarge map',
	'graph.onPerson.shrink': 'Shrink map',
	'graph.fullscreen.enter': 'Full screen',
	'graph.fullscreen.exit': 'Leave full screen',
	'graph.export.open': 'Export tree',
	'graph.export.heading': 'Export tree',
	'graph.export.titleField': 'Title',
	'graph.export.defaultTitle': (p: { name: string }) => `Family of ${p.name}`,
	'graph.export.untitled': 'Family tree',
	'graph.export.format': 'Format',
	'graph.export.png': 'Picture (PNG)',
	'graph.export.print': 'PDF / Print',
	'graph.export.paper': 'Paper, landscape',
	'graph.export.fits': (p: { pt: string }) =>
		`The whole tree fits on one page. Names print at ${p.pt} pt.`,
	'graph.export.smallNames': (p: { pt: string }) =>
		`The whole tree fits on one page, but names print at only ${p.pt} pt. A3 prints them larger.`,
	'graph.export.dates': 'Years of birth and death',
	'graph.export.withPrivate': 'Include private people',
	'graph.export.privateHint': (p: { count: number }) =>
		`${p.count === 1 ? 'One person or circle on this tree is' : `${p.count} people or circles on this tree are`} private. A print leaves the household.`,
	'graph.export.madeOn': (p: { date: string }) => `Made ${p.date}`,
	'graph.export.preview': 'Preview of the export',
	'graph.export.drawing': 'Drawing the tree…',
	'graph.export.failed': 'The tree could not be drawn. Try again, or with fewer people on the map.',
	'graph.export.download': 'Download PNG',
	'graph.export.printButton': 'Print…',
	'graph.export.born': (p: { year: number }) => `b. ${p.year}`,
	'graph.export.died': (p: { year: number }) => `d. ${p.year}`,
	'graph.export.lived': (p: { born: number; died: number }) => `${p.born} – ${p.died}`,
	'graph.export.livedUntilUnknown': (p: { born: number }) => `${p.born} – †`
};

/** The key set every translation of this area has to provide. */
export type SearchMessages = typeof search;
