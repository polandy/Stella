// Imported relatively, like `caption-words.ts`, so the module carries no SvelteKit alias.
import type { Translate } from '../i18n/translate';
import { kinshipLabel } from '../kinship/labels';
import { relationshipRowLabel } from '../relationships/labels';
import { roleTermLabel } from '../relationships/roles';
import type { TreeRole } from './model/tree-roles';
import type { GraphEdge } from './model/types';

// A former or widowed link says so in words: on the canvas its name is all a hover, screen reader or colour-blind reader gets.

/** The words with how the tie ended after them, where it has. */
export function withEnding(
	t: Translate,
	words: string,
	tie: { former?: boolean; widowed?: boolean }
): string {
	if (tie.former) return t('graph.former', { words });
	return tie.widowed ? t('graph.widowed', { words }) : words;
}

export function edgeWords(t: Translate, edge: GraphEdge): string {
	let words: string;
	if (edge.kin) words = kinshipLabel(t, edge.kin);
	else if (edge.typeKey)
		words = relationshipRowLabel(t, { typeKey: edge.typeKey, label: edge.label ?? '' });
	else words = edge.label ?? '';
	return words ? withEnding(t, words, edge) : words;
}

/** The role the family tree writes under a name ("Wife · former"), or undefined without words. */
export function treeRoleWords(t: Translate, role: TreeRole): string | undefined {
	const words = roleTermLabel(t, role.term, role.variant);
	return words ? withEnding(t, words, role) : undefined;
}
