import type { ProposedChange } from '../../../assistant/writes';
import { countIn } from '../../../gifts/stock-fit';
import { TranslatableError } from '../../../i18n/translatable';
import { countOf, descriptionOf, eanOf, stockItemToRaise } from '../gifts/stock';
import type { ProposalDeps, ShownEffect } from './proposals';
import { field, Refused, type Built, type Context } from './proposal-records';

// The gift stock's actions of a proposal (docs/dev/02 §2.28.14).

type StockChange = Extract<ProposedChange, { action: 'stock_add' | 'stock_give' }>;
type StockAdd = Extract<ProposedChange, { action: 'stock_add' }>;

/** Runs the use-case's own checks, so a proposal is refused rather than its confirmation. */
function orRefuse<T>(at: Context, change: StockAdd, check: () => T): T {
	try {
		return check();
	} catch (err) {
		if (err instanceof TranslatableError) throw new Refused(change.key, err.phrase(at.t));
		throw err; // untested: the checks throw only TranslatableError
	}
}

async function stockAdd(deps: ProposalDeps, at: Context, change: StockAdd): Promise<Built> {
	const { visibility } = change;
	const said = countIn(change.text);
	const title = change.count === undefined ? said.title : change.text;
	const count = change.count ?? said.count;
	const { ean, description } = orRefuse(at, change, () => ({
		ean: eanOf(change.ean ?? null),
		description: descriptionOf(change.description ?? null)
	}));
	const { reads } = deps.changeSets;
	const found = await stockItemToRaise(reads.stock, at.viewer, { ean, visibility });
	if (found) orRefuse(at, change, () => countOf(found.item.count + count, 1));
	const effects: ShownEffect[] = found
		? [
				{
					type: 'raises',
					sentence: at.t('gifts.stock.raised', {
						count,
						title: found.item.title,
						place: found.item.storedAt
					})
				}
			]
		: [];
	return {
		shown: {
			fields: [
				...field('title', title),
				...field('count', String(count)),
				...field('place', change.place),
				...field('value', change.value?.toString()),
				...field('code', ean ?? undefined),
				...field('description', description ?? undefined)
			],
			effects
		},
		command: {
			type: 'stock.add',
			payload: {
				title,
				note: change.note ?? null,
				url: null,
				value: change.value ?? null,
				count,
				ageFrom: change.ageFrom ?? null,
				ageTo: change.ageTo ?? null,
				boughtOn: change.boughtOn ?? null,
				boughtAt: change.boughtAt ?? null,
				storedAt: change.place ?? null,
				ean,
				description,
				visibility
			}
		}
	};
}

export async function buildStock(
	deps: ProposalDeps,
	at: Context,
	change: StockChange,
	personId: string
): Promise<Built> {
	if (change.action === 'stock_add') return stockAdd(deps, at, change);
	return {
		shown: { fields: field('occasion', change.occasion), effects: [] },
		command: {
			type: 'stock.assign',
			payload: {
				stockItemId: change.recordId,
				contactIds: [personId],
				occasion: change.occasion,
				giver: null
			}
		}
	};
}
