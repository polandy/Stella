// *Who has it?* for the one open idea several people get (docs/dev/02 §2.25.11).

/** Held by the card, not the sheet: the sheet is re-created while a removal is held. */
export function createGroupSheet() {
	let openId = $state<string | null>(null);
	let refused = $state<{ groupId: string; message: string } | null>(null);
	return {
		get openId() {
			return openId;
		},
		open: (groupId: string) => {
			openId = groupId;
		},
		setOpen: (next: boolean) => {
			if (!next) openId = refused = null;
		},
		/** The panel's `error` and `onRefused` for the open group; `posted` is a form action's answer. */
		propsFor: (groupId: string, posted?: { groupId: string; message: string } | null) => ({
			error: [refused, posted].find((e) => e?.groupId === groupId)?.message ?? null,
			onRefused: (message: string | null) => {
				refused = message === null ? null : { groupId, message };
			}
		})
	};
}
