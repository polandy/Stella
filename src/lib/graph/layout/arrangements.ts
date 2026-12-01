// Each arrangement is a one-off action, not a mode; an expand afterwards still adds only around the one expanded.
export const ARRANGEMENTS = [
	{ key: 'force', label: 'graph.arrange.force', hint: 'graph.arrange.force.hint' },
	{ key: 'tree', label: 'graph.arrange.tree', hint: 'graph.arrange.tree.hint' },
	{ key: 'circles', label: 'graph.arrange.circles', hint: 'graph.arrange.circles.hint' }
] as const;

export type ArrangementKey = (typeof ARRANGEMENTS)[number]['key'];
