export const common = {
	'common.save': 'Save',
	'common.saving': 'Saving…',
	'common.cancel': 'Cancel',
	/** Announced by the shell's activity indicator while the app is waiting for something. */
	'common.updating': 'Updating…',
	'common.remove': 'Remove',
	'common.edit': 'Edit',
	'common.add': 'Add',
	'common.close': 'Close',
	'common.done': 'Done',
	'common.open': 'Open',
	'common.search': 'Search',
	'common.loading': 'Loading…',
	'common.undo': 'Undo',
	'undo.done': 'Undone',
	'undo.saved.idea': (p: { name: string }) => `Idea noted for ${p.name}`,
	'undo.saved.todo': (p: { name: string }) => `To-do saved for ${p.name}`,
	'undo.saved.outing': (p: { name: string }) => `Outing saved for ${p.name}`,
	'undo.failed': 'That could not be undone.',
	'undo.needsConnection': 'Undo needs a connection.',
	/** The mark on the person a member has said they are (docs/dev/02 §2.1.3). */
	'common.you': 'You',
	'common.optional': 'optional',
	'common.today': 'today',
	'common.yesterday': 'yesterday',
	'common.tomorrow': 'tomorrow',
	'common.shared': 'Shared',
	'common.private': 'Private',
	'common.privateInline': 'private',
	'common.onlyYouSee': 'Only you can see this',
	'common.removeFailed': 'Could not remove it. It is back on the page.',
	'common.somethingWentWrong': 'Something went wrong. Please try again.',
	'common.visibility': 'Who can see this',
	'common.pageTitle': (p: { page: string }) => `${p.page} · Stella`
};

/** The key set every translation of this area has to provide. */
export type CommonMessages = typeof common;
