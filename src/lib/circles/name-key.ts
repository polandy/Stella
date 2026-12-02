// The one rule for which typed name means which circle; the repository's SQL (`lower(name) = ?` on a trimmed input) has to agree.

/** The key a typed circle name is matched by: trimmed, case-folded. */
export function circleNameKey(name: string): string {
	return name.trim().toLowerCase();
}
