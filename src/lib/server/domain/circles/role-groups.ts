import { roleKey } from '../../../circles/role-key';

/** The one rule for "the same" role: trimmed, case-folded, blank is none (such items are left out); a group is labelled by its most common spelling and groups run most common first, ties alphabetical in both. */
function foldByRole<T>(
	items: readonly T[],
	roleOf: (item: T) => string | null | undefined
): { label: string; items: T[] }[] {
	const byKey = new Map<string, { items: T[]; spellings: Map<string, number> }>();
	for (const item of items) {
		const key = roleKey(roleOf(item));
		if (key === null) continue;
		const role = (roleOf(item) ?? '').trim();
		const entry = byKey.get(key) ?? { items: [] as T[], spellings: new Map<string, number>() };
		entry.items.push(item);
		entry.spellings.set(role, (entry.spellings.get(role) ?? 0) + 1);
		byKey.set(key, entry);
	}
	return [...byKey.values()]
		.map((e) => {
			const label = [...e.spellings.entries()].sort(
				(a, b) => b[1] - a[1] || a[0].localeCompare(b[0])
			)[0][0];
			return { label, items: e.items };
		})
		.sort((a, b) => b.items.length - a.items.length || a.label.localeCompare(b.label));
}

/** Roles in use, most common first, ties alphabetical; blank roles drop out and `Teacher` and `teacher` fold into one. */
export function suggestRoles(usedRoles: readonly (string | null | undefined)[]): string[] {
	return foldByRole(usedRoles, (role) => role).map((group) => group.label);
}

/** The people of a circle who share one role; `role` is null for those who have none. */
export interface RoleGroup<T> {
	role: string | null;
	members: T[];
}

/** Members grouped by role in `suggestRoles` order, those without one last, the members' order kept. */
export function groupMembersByRole<T extends { role: string | null }>(
	members: readonly T[]
): RoleGroup<T>[] {
	const groups: RoleGroup<T>[] = foldByRole(members, (m) => m.role).map((g) => ({
		role: g.label,
		members: g.items
	}));
	const withoutRole = members.filter((m) => roleKey(m.role) === null);
	if (withoutRole.length > 0) groups.push({ role: null, members: withoutRole });
	return groups;
}
