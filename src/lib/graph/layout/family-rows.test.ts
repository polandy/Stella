import { describe, expect, it } from 'bun:test';
import { familyTreeLayout } from './family-tree';
import { defaultSizeOf, type SizeOf } from './geometry';
import { barSpans, crossingBars } from './bar-spans';
import {
	brunnerKeller,
	brunnerKellerWidened,
	loneParentOfCouple,
	pollari,
	pollariSizeOf,
	twoFamilies,
	twoHouseholds
} from './family-fixtures';
import { applyFilters } from '../model/graph-model';
import type { GraphFilters, GraphModel } from '../model/types';

/** Every order the map can list its people in; one `it` each, so no test runs more than one layout. */
const arrivals = (model: GraphModel) =>
	model.nodes.flatMap((_, k) => {
		const rotated = [...model.nodes.slice(k), ...model.nodes.slice(0, k)];
		return [rotated, [...rotated].reverse()];
	});
const listed = (nodes: GraphModel['nodes']) => nodes.map((n) => n.id).join(',');

describe('arrangeFamily', () => {
	describe('keeps each family together, so no bar crosses another', () => {
		// Names of every length, as the canvas measures them, not one width for all.
		const measured: SizeOf = (id) => ({ width: 50 + 9 * id.length, height: 64 });
		const crossings = (model: GraphModel) => {
			const { positions } = familyTreeLayout(model, measured);
			const members = new Set(model.nodes.map((n) => n.id));
			return crossingBars(barSpans(model.edges, positions, members, measured));
		};

		for (const [name, model] of Object.entries({
			twoHouseholds,
			brunnerKeller,
			brunnerKellerWidened,
			twoFamilies
		})) {
			describe(`in ${name}`, () => {
				it('has bars that could cross', () => {
					const { positions } = familyTreeLayout(model);
					expect(
						barSpans(model.edges, positions, new Set(positions.keys()), defaultSizeOf).length
					).toBeGreaterThan(1);
				});

				for (const nodes of arrivals(model)) {
					it(`arriving as ${listed(nodes)}`, () => {
						expect(crossings({ ...model, nodes })).toBe(0);
					});
				}
			});
		}
	});

	describe('drops straight down to an only child', () => {
		// Daniel's one son Timo on the row below: a bar with a jog in it would be a bar for one.
		const measured: SizeOf = (id) => ({ width: 50 + 9 * id.length, height: 64 });
		for (const [name, model] of Object.entries({
			brunnerKeller,
			brunnerKellerWidened,
			twoFamilies
		})) {
			it(`in ${name}`, () => {
				const { positions, routes } = familyTreeLayout(model, measured);
				const members = new Set(positions.keys());
				const spans = barSpans(model.edges, positions, members, measured);
				const onlyChildren = model.edges.filter((e) => {
					if (e.typeKey !== 'parent_child') return false;
					const route = routes?.get(e.id);
					return route !== undefined && new Set(route.waypoints.map((p) => p.x)).size > 1;
				});
				expect(onlyChildren.map((e) => e.id)).toEqual(
					model.edges
						.filter((e) => e.typeKey === 'parent_child')
						.filter((e) => {
							const siblings = model.edges.filter(
								(f) => f.typeKey === 'parent_child' && f.source === e.source
							);
							return siblings.length > 1;
						})
						.map((e) => e.id)
				);
				expect(crossingBars(spans)).toBe(0);
			});
		}

		it('puts Timo right under his father', () => {
			const { positions } = familyTreeLayout(brunnerKeller, measured);

			expect(positions.get('timo')!.x).toBe(positions.get('daniel')!.x);
		});
	});

	it('sets siblings side by side, the father’s family on the left and the mother’s on the right', () => {
		const { positions } = familyTreeLayout(brunnerKeller);
		const x = (id: string) => positions.get(id)!.x;
		const order = (ids: string[]) => [...ids].sort((a, b) => x(a) - x(b));

		// Hans and Rosa above Markus, Peter and Ursula above Sandra: his side left, hers right.
		expect(order(['hans', 'rosa', 'peter', 'ursula']).slice(0, 2).sort()).toEqual(['hans', 'rosa']);
		expect(order(['daniel', 'markus', 'sandra', 'corinne'])).toEqual([
			'daniel',
			'markus',
			'sandra',
			'corinne'
		]);
		const children = order(['lena', 'noah', 'elias', 'timo']);
		expect(children[0] === 'timo' || children[3] === 'timo').toBe(true);
	});

	describe('stands co-parents and the partners who married in where the bars stay clear', () => {
		const measured: SizeOf = (id) => ({ width: 50 + 9 * id.length, height: 64 });
		const placed = (model: GraphModel, nodes: GraphModel['nodes'], sizeOf: SizeOf) =>
			familyTreeLayout({ ...model, nodes }, sizeOf).positions;
		const between = (positions: ReturnType<typeof placed>, ids: string[]) => {
			const xs = ids.map((id) => positions.get(id)!.x);
			const y = positions.get(ids[0])!.y;
			return [...positions]
				.filter(([id, p]) => !ids.includes(id) && p.y === y)
				.filter(([, p]) => p.x > Math.min(...xs) && p.x < Math.max(...xs))
				.map(([id]) => id);
		};

		describe('keeps two parents of the same children together without a partnership entered', () => {
			for (const nodes of arrivals(pollari)) {
				it(`arriving as ${listed(nodes)}`, () => {
					const positions = placed(pollari, nodes, pollariSizeOf);

					expect(between(positions, ['francesco', 'wingkam'])).toEqual([]);
					expect(between(positions, ['pasquale', 'slotF'])).toEqual([]);
				});
			}
		});

		it('turns co-parents husband-left like any couple', () => {
			const { positions } = familyTreeLayout(pollari, pollariSizeOf);
			const x = (id: string) => positions.get(id)!.x;
			expect(x('francesco')).toBeLessThan(x('wingkam'));
		});

		describe('sets a partner from outside at the edge of their partner’s siblings', () => {
			for (const nodes of arrivals(pollari)) {
				it(`in pollari, arriving as ${listed(nodes)}`, () => {
					const positions = placed(pollari, nodes, pollariSizeOf);

					expect(between(positions, ['linda', 'andy', 'steve', 'sebi'])).toEqual([]);
				});
			}
			for (const nodes of arrivals(brunnerKellerWidened)) {
				it(`in brunnerKellerWidened, arriving as ${listed(nodes)}`, () => {
					const positions = placed(brunnerKellerWidened, nodes, measured);

					expect(between(positions, ['daniel', 'markus'])).toEqual([]);
					expect(between(positions, ['corinne', 'sandra'])).toEqual([]);
				});
			}
		});
	});

	describe('stands a lone parent’s children on that parent’s outer side', () => {
		// The owner's screenshot: Sebi and Steve entered under Francesco alone, beside his wife.
		for (const nodes of arrivals(loneParentOfCouple)) {
			it(`arriving as ${listed(nodes)}`, () => {
				const model = { ...loneParentOfCouple, nodes };
				const { positions } = familyTreeLayout(model, pollariSizeOf);
				const x = (id: string) => positions.get(id)!.x;
				const spans = barSpans(model.edges, positions, new Set(positions.keys()), pollariSizeOf);
				const outerEdge = x('francesco') - pollariSizeOf('francesco').width / 2;

				expect(x('francesco')).toBeLessThan(x('wingkam'));
				expect(Math.max(x('sebi'), x('steve'))).toBeLessThanOrEqual(outerEdge);
				expect(crossingBars(spans)).toBe(0);
			});
		}
	});

	describe('keeps its order when a filter takes lines away', () => {
		const measured: SizeOf = (id) => ({ width: 50 + 9 * id.length, height: 64 });
		const formerCouple: GraphModel = {
			...twoFamilies,
			edges: twoFamilies.edges.map((e) => (e.typeKey === 'spouse' ? { ...e, former: true } : e))
		};
		const cases: [string, GraphModel, GraphFilters][] = [
			['pollari, family lines only', pollari, { categories: ['family'] }],
			['brunnerKellerWidened, family lines only', brunnerKellerWidened, { categories: ['family'] }],
			['a former couple, former links off', formerCouple, { hideFormer: true }]
		];
		for (const [name, model, filters] of cases) {
			it(`in ${name}`, () => {
				const whole = familyTreeLayout(model, measured).positions;
				const filtered = applyFilters(model, filters);
				expect(filtered.edges.length).toBeLessThan(model.edges.length);
				const kept = familyTreeLayout(filtered, measured, [], model.edges).positions;
				expect([...kept]).toEqual([...whole].filter(([id]) => kept.has(id)));
			});
		}
	});
});
