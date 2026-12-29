// A person's journal: their days, written down (docs/dev/02 §2.20).

export const journal = {
	'journal.title': (p: { name: string }) => `${p.name}’s journal · Stella`,
	'journal.heading': 'Journal',
	'journal.intro': (p: { name: string }) => `Moments in ${p.name}’s life, day by day.`,
	'journal.newEntry': 'Write a moment',
	'journal.titleOptional': 'Title (optional)',
	'journal.entry': 'Moment',
	'journal.bodyPlaceholder': 'What happened?',
	'journal.bodyHint': '@ for people, # for tags, Markdown works too',
	'journal.joinsThatDay': 'This will be added to your moment of that day.',
	'journal.draft.back': 'Brought back, not saved yet.',
	'journal.draft.backWithoutPhotos': 'Brought back without its photos. Pick them again.',
	'journal.draft.discard': 'Discard',
	'journal.focus.open': 'Focus',
	'journal.focus.leave': 'Leave',
	'journal.focus.leaveLabel': 'Leave Focus',
	'journal.focus.mention': 'Mention a person',
	'journal.focus.tag': 'Add a tag',
	'journal.saveEntry': 'Save moment',
	'journal.by': (p: { author: string }) => `by ${p.author}`,
	'journal.byYou': 'by you',
	'journal.editEntry': 'Edit moment',
	'journal.saveChanges': 'Save changes',
	'journal.changesDiscarded': 'Changes discarded',
	'journal.editSaveFailed': 'Could not save the changes. Try again.',
	'journal.deleteEntry': 'Delete moment',
	'journal.entryRemoved': 'Moment removed',
	'journal.removedFor': (p: { names: string }) => `Moment removed for ${p.names}`,
	'journal.with': (p: { names: string }) => `with ${p.names}`,
	'journal.subjects.label': 'About',
	'journal.subjects.add': 'Add someone',
	'journal.subjects.lastOne': 'A moment is about someone. To drop it, delete it.',
	'journal.edit.photos': 'Photos',
	'journal.edit.removePhoto': (p: { n: number; count: number }) =>
		`Remove photo ${p.n} of ${p.count}`,
	'journal.edit.removeNewPhoto': (p: { n: number; count: number }) =>
		`Drop new photo ${p.n} of ${p.count}`,
	'journal.edit.photosRemoved': (p: { count: number }) =>
		p.count === 1 ? '1 photo goes when you save' : `${p.count} photos go when you save`,
	'journal.immichPhotoUnavailable': 'Photo not available from Immich',
	'journal.photoAlt': (p: { name: string; day: string }) => `${p.name}, ${p.day}`,
	'journal.empty.title': 'No moments yet.',
	'journal.empty.hint': (p: { name: string }) =>
		`Capture ${p.name}’s first moment — a milestone, a funny quote, a good day.`,
	'journal.empty.write': 'Write the first moment',
	'journal.uploadFailed': 'Could not save. Try standard JPEG or PNG images.',
	'journal.tags.filter': 'Filter by tag',
	'journal.tags.all': 'All',
	'journal.tags.onlyYou': 'Only you see this tag: it is only on your private moments',
	'journal.tags.filtered': (p: { count: number; names: readonly string[] }) => {
		const tags = p.names.map((name) => `#${name}`).join(' + ');
		return p.count === 1 ? `1 moment with ${tags}` : `${p.count} moments with ${tags}`;
	},
	'journal.tags.showAll': 'Show all',
	'journal.tags.none': 'No moments with this tag.',
	'journal.tags.noneHint': 'A tag is a #word in a moment’s text.',
	// The tags list and a tag's own page (docs/dev/02 §2.20.2).
	'journal.tags.allTags': 'All tags',
	'journal.tags.listTitle': 'Tags',
	'journal.tags.listIntro': 'What your household files its moments under, most used first.',
	'journal.tags.listHint':
		'Write #word in a moment to tag it. A tag with a lock is on your private moments only.',
	'journal.tags.listEmpty': 'No tags yet',
	'journal.tags.summary': (p: { moments: number; people: number }) =>
		`${p.moments === 1 ? '1 moment' : `${p.moments} moments`} about ${p.people === 1 ? '1 person' : `${p.people} people`}`,
	'journal.tags.unknown': (p: { name: string }) => `No moments with #${p.name}`
};

/** The key set every translation of this area has to provide. */
export type JournalMessages = typeof journal;
