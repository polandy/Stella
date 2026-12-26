// What the member has typed and not saved, so the sign-in button never throws it away (docs/dev/02 §2.18).

/** A form field as far as this needs one. */
export interface Field {
	readonly isConnected: boolean;
	readonly type: string;
	readonly value: string;
	readonly checked?: boolean;
}

const contentOf = (field: Field): string =>
	field.type === 'checkbox' || field.type === 'radio' ? String(field.checked) : field.value;

export interface EditedFields {
	/** The member is about to edit `field`: remember what it holds. */
	entered(field: Field): void;
	/** Whether a field still on the page holds something other than when it was entered. */
	any(): boolean;
}

export function editedFields(): EditedFields {
	const before = new Map<Field, string>();
	return {
		entered(field) {
			for (const known of before.keys()) if (!known.isConnected) before.delete(known);
			if (!before.has(field)) before.set(field, contentOf(field));
		},
		any: () =>
			[...before].some(([field, content]) => field.isConnected && contentOf(field) !== content)
	};
}
