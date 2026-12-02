// Tells the `<dialog>` only what changed, as `showModal()` on an open one throws, and runs `onOpen` once per opening; always-open dialogs use `{@attach (d) => d.showModal()}`.

/** As much of an `HTMLDialogElement` as keeping it in step needs. */
export interface ModalDialog {
	readonly open: boolean;
	showModal(): void;
	close(): void;
}

/** Call from an `$effect`; `onOpen` runs just before the dialog shows. */
export function syncModal(
	dialog: ModalDialog | undefined,
	open: boolean,
	onOpen?: () => void
): void {
	if (!dialog) return;
	if (open && !dialog.open) {
		onOpen?.();
		dialog.showModal();
	} else if (!open && dialog.open) dialog.close();
}
