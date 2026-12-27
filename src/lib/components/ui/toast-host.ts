/** As much of a `Document` as finding the toasts' place needs. */
export interface HostDocument<Host> {
	readonly activeElement: { closest(selector: string): Host | null } | null;
	querySelectorAll(selector: string): ArrayLike<Host>;
}

const MODAL = 'dialog:modal';

/** A modal dialog makes the rest of the page inert, so the toasts move into the one in front: the focused one, else the last. */
export function toastHost<Host>(doc: HostDocument<Host>, home: Host): Host {
	const modals = doc.querySelectorAll(MODAL);
	return doc.activeElement?.closest(MODAL) ?? modals[modals.length - 1] ?? home;
}
