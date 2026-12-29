// *Use our form* under a stock item's description (docs/dev/02 §2.28.17).

export const giftsStockUniform = {
	'gifts.stock.uniform.use': 'Use our form',
	'gifts.stock.uniform.cancel': 'Cancel',
	'gifts.stock.uniform.original': 'Back to original',
	'gifts.stock.uniform.fromAssistant': 'from the assistant',
	'gifts.stock.uniform.goesTo': (p: { host: string }) => `The text goes to ${p.host}.`,
	'gifts.stock.uniform.staysHere': 'The text stays on this Stella.',
	'gifts.stock.uniform.working': 'The assistant is writing …',
	'gifts.stock.uniform.done': 'Rewritten. Check the text.',
	'gifts.stock.uniform.restored': 'Your text is back.',
	'gifts.stock.uniform.unreachable': 'Not reachable. Your text stays.',
	'gifts.stock.uniform.slow': 'Too slow. Your text stays.',
	'gifts.stock.uniform.unusable': 'No usable answer. Your text stays.',
	'gifts.stock.uniform.changed': 'Text changed. Nothing replaced.',
	'gifts.stock.uniform.same': 'The text already has this form.',
	'gifts.stock.uniform.offline': 'Needs a connection.'
};

export type GiftsStockUniformMessages = typeof giftsStockUniform;
