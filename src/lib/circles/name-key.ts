// The one rule for which typed name means which circle, on the screen and in the repository's lookup.

/** The key a typed circle name is matched by: trimmed, case-folded. */
export function circleNameKey(name: string): string {
	return name.trim().toLowerCase();
}
