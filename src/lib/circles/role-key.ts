// Trimmed and case-folded, blank meaning none; server and page group members and match photo roles with this one rule.

/** The key a role is matched by, or null for no role. */
export function roleKey(role: string | null | undefined): string | null {
	const trimmed = (role ?? '').trim();
	return trimmed === '' ? null : trimmed.toLowerCase();
}
