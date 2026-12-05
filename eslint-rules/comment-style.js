// Comment style (docs/dev/08 §8.2): a comment is a short `//` line that says why, never a
// `/* */` block. JSDoc (`/** */`) and tool directives stay.
export const MAX_COMMENT_LENGTH = 200;

const directive = /^\s*(eslint|global|jshint|istanbul|c8|@ts-|#__|webpackChunkName|prettier-)/;

/** @type {import('eslint').Rule.RuleModule} */
const rule = {
	meta: {
		type: 'suggestion',
		schema: [],
		messages: {
			block:
				'Block comment: use `//` lines instead of a `/* */` block (docs/dev/lint-rules.md#block-comments).',
			long: `Comment over ${MAX_COMMENT_LENGTH} characters: use a shorter line and put the rationale in the docs instead (docs/dev/lint-rules.md#long-comments).`
		}
	},
	create(context) {
		return {
			Program() {
				for (const comment of context.sourceCode.getAllComments()) {
					if (
						comment.type === 'Block' &&
						!comment.value.startsWith('*') &&
						!directive.test(comment.value)
					) {
						context.report({
							loc: /** @type {import('estree').SourceLocation} */ (comment.loc),
							messageId: 'block'
						});
					}
					if (
						comment.type === 'Line' &&
						!directive.test(comment.value) &&
						comment.value.trim().length > MAX_COMMENT_LENGTH
					) {
						context.report({
							loc: /** @type {import('estree').SourceLocation} */ (comment.loc),
							messageId: 'long'
						});
					}
				}
			}
		};
	}
};

export default { rules: { 'comment-style': rule } };
