import { tick } from 'svelte';
import type { ExplorerController } from '#lib/graph/cytoscape/explorer.js';
import type { ExplorerCommand, ExplorerEvent } from '#lib/graph/explorer-state.js';
import { spacingFor } from '#lib/graph/layout/density.js';
import type { ArrangementKey } from '#lib/graph/layout/arrangements.js';
import { findConnectionPath } from '#lib/graph/model/connection-path.js';
import type { GraphDataSource } from '#lib/graph/model/types.js';
import { canExpand } from '#lib/graph/model/rings.js';
import type { CircleRole } from '#lib/graph/model/ego-network.js';
import type { ExploredMap } from './explored-map.svelte';
import type { PreferenceStores } from './kept-preferences';
import type { ExplorerView } from './explorer-view.svelte';

export interface ExplorerCommandsInput {
	explored: ExploredMap;
	view: () => ExplorerView;
	controller: () => ExplorerController | null;
	stores: () => PreferenceStores;
	pathSource: () => GraphDataSource;
	dispatch: (event: ExplorerEvent) => Promise<void>;
	arrangeNow: (key: ArrangementKey) => void;
	/** Whether joining a group has settled the map on its own; cleared before an arrangement is asked for. */
	sync: { settledForGroups: boolean };
	centerId: () => string | null;
	maxRings: () => number;
	/** The circle being peeked at, with the roles to narrow it by once they have arrived. */
	peekedCircle: () => {
		id: string | null;
		options: readonly { role: CircleRole }[];
		chosen: ReadonlySet<CircleRole>;
	};
	onFullscreenExit: () => void;
}

/** What the explorer's state machine asks the page to do, and what the map's own controls do. */
export function explorerCommands(input: ExplorerCommandsInput) {
	async function expand(id: string) {
		// Past the embedded map's last ring the reader goes to the explorer route (docs/dev/02 §2.7).
		if (input.centerId() !== null && !canExpand(input.view().rings, id, input.maxRings())) return;
		// Until the circle's roles have arrived there is nothing to narrow by: open it whole.
		const peeked = input.peekedCircle();
		const narrowed = peeked.id === id && peeked.options.length > 0;
		await input.explored.expand(
			id,
			narrowed
				? { chosen: new Set(peeked.chosen), all: new Set(peeked.options.map((o) => o.role)) }
				: undefined
		);
	}

	async function reveal(id: string) {
		await input.explored.reveal(id);
		void input.dispatch({ type: 'found', id });
		input.controller()?.focus(id);
	}

	async function carryOut(command: ExplorerCommand): Promise<void> {
		const stores = input.stores();
		switch (command.kind) {
			case 'expand':
				return expand(command.id);
			case 'tracePath': {
				const found = await findConnectionPath(input.pathSource(), command.from, command.to);
				if (found) input.explored.merge(found.model);
				return input.dispatch({ type: 'pathTraced', path: found });
			}
			case 'arrange':
				// Leaving the tree may bring the groups back; they settle the map themselves.
				input.sync.settledForGroups = false;
				await tick();
				if (!input.sync.settledForGroups) input.arrangeNow(command.key);
				return;
			case 'keepSwitch':
				return stores.switches?.save(command.name, command.on);
			case 'keepDensity':
				return stores.density?.save(command.density);
			case 'respace':
				// Only the free arrangement re-runs on a new density; the tree and circles follow on the next expand.
				input.controller()?.setSpacing(spacingFor(command.density));
				if (command.rearrange) input.controller()?.arrange();
				return;
			case 'keepViews':
				return stores.views?.save(command.views);
			case 'leftFullscreen':
				return input.onFullscreenExit();
			case 'screenChanged':
				return input.controller()?.screenChanged();
		}
	}

	return { expand, reveal, carryOut };
}
