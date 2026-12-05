// Type assertions (docs/dev/lint-rules.md): a cast hides a wrong type from the compiler and the review.
export const CAST_REASON = /\/\/\s*cast:\s*\S/;

/** @param {{ type: string }} node */
const isAssertion = (node) => node.type === 'TSAsExpression' || node.type === 'TSTypeAssertion';

/** @param {import('estree').Node & { typeAnnotation?: { type: string, typeName?: { name?: string } } }} node */
const isConst = (node) =>
	node.typeAnnotation?.type === 'TSTypeReference' && node.typeAnnotation.typeName?.name === 'const';

/** @type {Record<string, import('eslint').Rule.RuleModule>} */
const rules = {
	'no-double-assertion': {
		meta: {
			type: 'problem',
			schema: [],
			messages: {
				double:
					'Chained type assertion (`as unknown as T`, `as any as T`): use a type guard, a validator or a corrected type instead (docs/dev/lint-rules.md#double-type-assertions).'
			}
		},
		create(context) {
			return {
				/** @param {import('estree').Node & { expression: { type: string } }} node */
				TSAsExpression(node) {
					if (isAssertion(node.expression)) context.report({ node, messageId: 'double' });
				},
				/** @param {import('estree').Node & { expression: { type: string } }} node */
				TSTypeAssertion(node) {
					if (isAssertion(node.expression)) context.report({ node, messageId: 'double' });
				}
			};
		}
	},
	'cast-needs-reason': {
		meta: {
			type: 'suggestion',
			schema: [],
			messages: {
				plain:
					'Type assertion without a reason: use a type guard or a corrected type instead, or end the line with `// cast: <why it is safe>` (docs/dev/lint-rules.md#type-assertions).'
			}
		},
		create(context) {
			const { sourceCode } = context;
			/** @param {import('estree').Node & { expression: { type: string }, parent?: { type: string } }} node */
			const check = (node) => {
				// A chain, links included, is the double-assertion rule's finding; `as const` narrows, it does not override.
				if (isConst(node) || isAssertion(node.expression)) return;
				if (node.parent && isAssertion(node.parent)) return;
				const lines = new Set([node.loc?.start.line, node.loc?.end.line]);
				const explained = sourceCode
					.getAllComments()
					.some(
						(comment) =>
							comment.type === 'Line' &&
							lines.has(comment.loc?.end.line) &&
							CAST_REASON.test(`//${comment.value}`)
					);
				if (!explained) context.report({ node, messageId: 'plain' });
			};
			return { TSAsExpression: check, TSTypeAssertion: check };
		}
	}
};

export default { rules };
