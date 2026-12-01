// Imported relatively, like `caption-words.ts`, so the module carries no SvelteKit alias.
import type { Translate } from '../i18n/translate';
import { kinshipLabel } from '../kinship/labels';
import { relationshipRowLabel } from '../relationships/labels';
import { roleTermLabel } from '../relationships/roles';
import type { TreeRole } from './model/tree-roles';
import type { GraphEdge } from './model/types';

// A former link says so in words: on the canvas its name is all a hover, screen reader or colour-blind reader gets.

const asFormer = (t: Translate, words: string) => t('graph.former', { words });

export function edgeWords(t: Translate, edge: GraphEdge): string {
	let words: string;
	if (edge.kin) words = kinshipLabel(t, edge.kin);
	else if (edge.typeKey)
		words = relationshipRowLabel(t, { typeKey: edge.typeKey, label: edge.label ?? '' });
	else words = edge.label ?? '';
	return edge.former && words ? asFormer(t, words) : words;
}

/** The role the family tree writes under a name ("Wife · former"), or undefined without words. */
export function treeRoleWords(t: Translate, role: TreeRole): string | undefined {
	const words = roleTermLabel(t, role.term, role.variant);
	if (!words) return undefined;
	return role.former ? asFormer(t, words) : words;
}
