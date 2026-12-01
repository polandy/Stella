import type { ArrangementKey } from './layout/arrangements';

// The tree starts with line names off, as roles say it; the in-tree choice never overwrites the per-device habit (docs/dev/05 §5.8).

export interface LabelsState {
	/** The reader's Labels switch as this device keeps it, for every other arrangement. */
	habit: boolean;
	/** The switch inside the tree; off each time the tree is entered. */
	inTree: boolean;
}

/** Whether the switch stands on, with `rolesInstead` true while the tree writes roles. */
export function labelsOn(state: LabelsState, rolesInstead: boolean): boolean {
	return rolesInstead ? state.inTree : state.habit;
}

/** The state after the reader flips the switch: the tree's choice in the tree, else the habit. */
export function toggledLabels(state: LabelsState, rolesInstead: boolean): LabelsState {
	return rolesInstead ? { ...state, inTree: !state.inTree } : { ...state, habit: !state.habit };
}

/** The state after arranging `from` one way `to` another: entering the tree starts it off. */
export function labelsAfterArranging(
	state: LabelsState,
	from: ArrangementKey,
	to: ArrangementKey
): LabelsState {
	return to === 'tree' && from !== 'tree' ? { ...state, inTree: false } : state;
}

/** What last put somebody in the selection. */
export type SelectionCause = 'opened' | 'tapped' | 'found' | 'treeRelaid';

/** Whether the selection is a question asked: a tap or search is; the opening centre and a just-expanded person are not. */
export function selectionAsked(cause: SelectionCause): boolean {
	return cause === 'tapped' || cause === 'found';
}

/** In the family tree an expand bringing somebody new lays it all out again, so newcomers land in their row; Free and By circle move nobody. */
export function treeRelaidFor(
	arrangedBy: ArrangementKey,
	before: ReadonlySet<string>,
	after: ReadonlySet<string>
): boolean {
	return arrangedBy === 'tree' && [...after].some((id) => !before.has(id));
}
