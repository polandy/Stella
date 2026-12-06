// `unknown` in an exported signature (docs/dev/lint-rules.md): it pushes the type check onto every caller.
export const BOUNDARY_NAME =
	/^(parse|validate|safeParse|decode|deserialize|coerce|normalize|sanitize)/;

/**
 * @param {unknown} node
 * @returns {boolean}
 */
const containsUnknown = (node) => {
	if (!node || typeof node !== 'object') return false;
	if (Array.isArray(node)) return node.some(containsUnknown);
	const typed = /** @type {Record<string, unknown> & { type?: string }} */ (node);
	if (typed.type === 'TSUnknownKeyword') return true;
	return Object.entries(typed).some(([key, value]) => key !== 'parent' && containsUnknown(value));
};

/** @param {{ returnType?: { typeAnnotation?: { type: string } } }} fn */
const isGuard = (fn) => fn.returnType?.typeAnnotation?.type === 'TSTypePredicate';

/** @type {Record<string, import('eslint').Rule.RuleModule>} */
const rules = {
	'no-unknown-signature': {
		meta: {
			type: 'suggestion',
			schema: [],
			messages: {
				unknown:
					'`unknown` in the signature of exported `{{name}}`: use a concrete type, a generic, or a parse function at the boundary instead (docs/dev/lint-rules.md#unknown-in-exported-signatures).'
			}
		},
		create(context) {
			/** @param {any} fn @param {string} name */
			const check = (fn, name) => {
				if (!fn || !name || BOUNDARY_NAME.test(name) || isGuard(fn)) return;
				const found = fn.params.some(containsUnknown) || containsUnknown(fn.returnType);
				if (found) context.report({ node: fn, messageId: 'unknown', data: { name } });
			};
			/** @param {any} node */
			const fromInit = (node) => {
				const init = node?.init;
				if (init?.type === 'ArrowFunctionExpression' || init?.type === 'FunctionExpression')
					check(init, node.id?.name);
			};
			return {
				/** @param {any} node */
				ExportNamedDeclaration(node) {
					const declaration = node.declaration;
					if (
						declaration?.type === 'FunctionDeclaration' ||
						declaration?.type === 'TSDeclareFunction'
					)
						check(declaration, declaration.id?.name);
					if (declaration?.type === 'VariableDeclaration')
						for (const declarator of declaration.declarations) fromInit(declarator);
				},
				/** @param {any} node */
				ExportDefaultDeclaration(node) {
					const declaration = node.declaration;
					if (
						declaration?.type === 'FunctionDeclaration' ||
						declaration?.type === 'TSDeclareFunction' ||
						declaration?.type === 'ArrowFunctionExpression'
					)
						check(declaration, declaration.id?.name ?? 'default');
				}
			};
		}
	}
};

export default { rules };
