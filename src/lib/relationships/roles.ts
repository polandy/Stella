// Imported relatively, like `labels.ts`, so the module carries no SvelteKit alias.
import { hasMessage, type Translate } from '../i18n/translate';
import type { KinTerm, KinVariant } from '../kinship/kinship';
import type { ParentKind } from './parent-kinds';

// What somebody is to the page's person: the type's other side as a noun, gendered where on record (docs/dev/05 §5.5).

/** The roles a stored tie names that the worked-out relatives do not. */
type TieRole =
	| 'parent'
	| 'child'
	| 'adoptive-parent'
	| 'adoptive-child'
	| 'foster-parent'
	| 'foster-child'
	| 'godparent'
	| 'godchild'
	| 'partner'
	| 'spouse'
	| 'friend'
	| 'colleague'
	| 'mentor'
	| 'mentee'
	| 'neighbor'
	| 'carer'
	| 'cared-for'
	| 'acquaintance'
	| 'knows'
	| 'connected';

/** A role the card can say: one of the kinship engine's terms, or a tie's own. */
export type RoleTerm = KinTerm | TieRole;

/** Built-in types' two ends as roles; a household's own type has none. */
const ROLES: Readonly<Record<string, { forward: RoleTerm; reverse: RoleTerm }>> = {
	parent_child: { forward: 'parent', reverse: 'child' },
	grandparent_grandchild: { forward: 'grandparent', reverse: 'grandchild' },
	great_grandparent_great_grandchild: { forward: 'great-grandparent', reverse: 'great-grandchild' },
	sibling: { forward: 'sibling', reverse: 'sibling' },
	half_sibling: { forward: 'half-sibling', reverse: 'half-sibling' },
	aunt_uncle_niece_nephew: { forward: 'aunt-uncle', reverse: 'niece-nephew' },
	godparent_godchild: { forward: 'godparent', reverse: 'godchild' },
	cousin: { forward: 'cousin', reverse: 'cousin' },
	parent_in_law_child_in_law: { forward: 'parent-in-law', reverse: 'child-in-law' },
	sibling_in_law: { forward: 'sibling-in-law', reverse: 'sibling-in-law' },
	partner: { forward: 'partner', reverse: 'partner' },
	spouse: { forward: 'spouse', reverse: 'spouse' },
	friend: { forward: 'friend', reverse: 'friend' },
	colleague: { forward: 'colleague', reverse: 'colleague' },
	mentor_mentee: { forward: 'mentor', reverse: 'mentee' },
	neighbor: { forward: 'neighbor', reverse: 'neighbor' },
	cares_for: { forward: 'carer', reverse: 'cared-for' },
	acquaintance: { forward: 'acquaintance', reverse: 'acquaintance' },
	knows: { forward: 'knows', reverse: 'knows' },
	other: { forward: 'connected', reverse: 'connected' }
};

/** One row of a person's ties, as far as its role needs it. */
interface RoleRow {
	typeKey: string;
	/** Which of the type's labels the row reads from the page's side; forward when unsaid. */
	side?: 'forward' | 'reverse';
	/** A `parent_child` row's kind; biological when unsaid. */
	parentKind?: ParentKind | null;
}

/** A parent or child said with the tie's kind; only the label carries it, grouping keeps the plain role. */
const KINDED_ROLES: Readonly<
	Record<Exclude<ParentKind, 'biological'>, Record<'parent' | 'child', RoleTerm>>
> = {
	adoptive: { parent: 'adoptive-parent', child: 'adoptive-child' },
	foster: { parent: 'foster-parent', child: 'foster-child' },
	step: { parent: 'step-parent', child: 'step-child' }
};

/** The other end's role, or null for a household's own type. */
export function otherEndRole(row: RoleRow): RoleTerm | null {
	const ends = Object.hasOwn(ROLES, row.typeKey) ? ROLES[row.typeKey] : null;
	if (!ends) return null;
	return (row.side ?? 'forward') === 'forward' ? ends.reverse : ends.forward;
}

/** Kinship words where shared; a household's type reads as the far side's label, else the row's own. */
export function relationshipRoleLabel(
	t: Translate,
	row: RoleRow & { label: string },
	variant: KinVariant,
	otherSideLabel?: string
): string {
	const role = otherEndRole(row);
	if (role === null) return otherSideLabel ?? row.label;
	return roleTermLabel(t, kindedRole(role, row.parentKind), variant) ?? row.label;
}

function kindedRole(role: RoleTerm, kind: ParentKind | null | undefined): RoleTerm {
	if (!kind || kind === 'biological' || (role !== 'parent' && role !== 'child')) return role;
	return KINDED_ROLES[kind][role];
}

/** A role in the viewer's language, or null so the caller can fall back. */
export function roleTermLabel(t: Translate, role: RoleTerm, variant: KinVariant): string | null {
	const kinKey = `kinship.term.${role}.${variant}`;
	if (hasMessage(kinKey)) return t(kinKey);
	const tieKey = `relationships.role.${role}.${variant}`;
	return hasMessage(tieKey) ? t(tieKey) : null;
}
