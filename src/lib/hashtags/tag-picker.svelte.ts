import {
	chooseRow,
	followCaret,
	moveHighlight,
	suggestTags,
	TAG_LIST_CLOSED,
	tagListKey,
	tagRows,
	type KnownTag,
	type TagListState,
	type TagRow
} from './picker';

// Decisions in `picker.ts`; the host keeps owning its text, and it never opens with the `@` list, as a caret is in a handle or a tag.
export class TagPicker {
	#state = $state<TagListState>(TAG_LIST_CLOSED);
	readonly #known: () => readonly KnownTag[];
	readonly rows: TagRow[] = $derived.by(() =>
		this.#state.active ? tagRows(suggestTags(this.#state.active.query, this.#known())) : []
	);

	constructor(known: () => readonly KnownTag[]) {
		this.#known = known;
	}

	get open(): boolean {
		return this.rows.length > 0;
	}

	/** The tag being typed: where its `#` is and what follows it. */
	get active(): TagListState['active'] {
		return this.#state.active;
	}

	get highlighted(): number {
		return this.#state.highlighted;
	}

	set highlighted(index: number) {
		this.#state = { ...this.#state, highlighted: index };
	}

	follow(text: string, caret: number): void {
		this.#state = followCaret(text, caret);
	}

	close(): void {
		this.#state = TAG_LIST_CLOSED;
	}

	move(by: 1 | -1): void {
		this.#state = moveHighlight(this.#state, by, this.rows.length);
	}

	/** While open it takes the arrows, Escape, and Enter or Tab (handed to `onChoose`); true when it took the key. */
	key(event: KeyboardEvent, onChoose: (index: number) => void): boolean {
		const intent = this.open ? tagListKey(event.key) : null;
		if (!intent) return false;
		event.preventDefault();
		if (intent === 'next') this.move(1);
		else if (intent === 'previous') this.move(-1);
		else if (intent === 'choose') onChoose(this.highlighted);
		else this.close();
		return true;
	}

	/** The text with row `index` written in, and where the caret goes; the list closes. */
	choose(
		text: string,
		caret: number,
		index = this.highlighted
	): { text: string; caret: number } | null {
		const result = chooseRow(text, caret, this.#state, this.rows[index]);
		if (result) this.close();
		return result;
	}
}
