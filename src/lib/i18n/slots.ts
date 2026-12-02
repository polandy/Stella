// A message is one whole sentence; the parts a component styles or links come back as slots, placed where the language put them.

/** One piece of a said sentence: the language's own words, or a slot the component fills. */
export type Piece<Slot extends string> = { readonly text: string } | { readonly slot: Slot };

// A unit separator: no name, message or translation can carry it.
const MARK = '\u001f';
const MARKED = new RegExp(`${MARK}(\\d+)${MARK}`);

/** Says `say` with a marker for every slot, then cuts the sentence at the markers. */
export function piecesOf<Slot extends string>(
	slots: readonly Slot[],
	say: (marks: Record<Slot, string>) => string
): Piece<Slot>[] {
	const marks = Object.fromEntries(
		slots.map((slot, index) => [slot, `${MARK}${index}${MARK}`])
	) as Record<Slot, string>;

	// `split` on a capturing pattern alternates text and captures, so odd places are the slots.
	return say(marks)
		.split(MARKED)
		.flatMap((piece, place): Piece<Slot>[] => {
			if (place % 2 === 1) return [{ slot: slots[Number(piece)]! }];
			return piece === '' ? [] : [{ text: piece }];
		});
}
