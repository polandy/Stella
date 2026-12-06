// Magic strings (docs/dev/lint-rules.md#magic-strings): a compared or cross-file literal belongs in a named constant.
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import svelteParser from 'svelte-eslint-parser';
import ts from 'typescript-eslint';

export const MIN_REPEATED_LENGTH = 3;
const TRANSLATORS = new Set(['t', 'say', 'phrase', 'messageKey']);
const EQUALITY = new Set(['===', '!==', '==', '!=']);
const KEYED = new Set([
	'Property',
	'PropertyDefinition',
	'MethodDefinition',
	'AccessorProperty',
	'TSPropertySignature',
	'TSAbstractPropertyDefinition',
	'TSAbstractMethodDefinition'
]);
const FUNCTIONS = new Set(['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression']);

/**
 * The fields this rule reads, of an ESTree, TSESTree or Svelte node.
 * @typedef {{ type: string, parent?: Node | undefined, value?: unknown, operator?: string, directive?: string, name?: string, kind?: string,
 *   source?: Node, key?: Node, property?: Node, left?: Node, right?: Node, test?: Node, discriminant?: Node, callee?: Node,
 *   typeAnnotation?: Node, typeName?: Node, [key: string]: unknown }} Node
 */

/** @returns {value is Node} @param {unknown} value */
const isNode = (value) =>
	typeof value === 'object' && value !== null && 'type' in value && typeof value.type === 'string';

/** @param {Node | undefined} node */
const isTypeof = (node) => node?.type === 'UnaryExpression' && node.operator === 'typeof';

/** @param {Node} node */
const isAsConst = (node) =>
	node.type === 'TSAsExpression' &&
	node.typeAnnotation?.type === 'TSTypeReference' &&
	node.typeAnnotation.typeName?.name === 'const';

/** @param {Node} node */
const isTranslatorCall = (node) => {
	const callee = node.callee;
	const name = callee?.type === 'MemberExpression' ? callee.property?.name : callee?.name;
	return name !== undefined && TRANSLATORS.has(name);
};

/** @param {Node} node */
const isClassAttribute = (node) =>
	(node.type === 'SvelteAttribute' && node.key?.name === 'class') ||
	(node.type === 'SvelteDirective' && node.kind === 'Class');

/** @param {Node} node */
const isExportedConstant = (node) =>
	node.type === 'VariableDeclarator' &&
	node.parent?.type === 'VariableDeclaration' &&
	node.parent.kind === 'const' &&
	node.parent.parent?.type === 'ExportNamedDeclaration';

/**
 * Where a string literal stands: `null` when it is exempt, else whether it is compared.
 * @param {Node} node
 * @returns {{ value: string, compared: boolean } | null}
 */
export function classify(node) {
	const value = node.value;
	if (node.type !== 'Literal' || typeof value !== 'string') return null;
	const parent = node.parent;
	if (!parent) return { value, compared: false };
	if (parent.type === 'ExpressionStatement' && parent.directive) return null;
	if (parent.source === node || parent.type === 'TSLiteralType') return null;
	if (parent.type === 'TSExternalModuleReference' || parent.type === 'TSModuleDeclaration')
		return null;
	if ((KEYED.has(parent.type) || parent.type === 'TSEnumMember') && parent.key === node)
		return null;
	if (parent.type === 'MemberExpression' && parent.property === node) return null;
	if (parent.type === 'BinaryExpression' && parent.operator === 'in' && parent.left === node)
		return null;
	const comparing =
		(parent.type === 'BinaryExpression' && EQUALITY.has(parent.operator ?? '')) ||
		(parent.type === 'SwitchCase' && parent.test === node);
	let callSeen = false;
	/** @type {Node | undefined} */
	let at = parent;
	for (; at; at = at.parent) {
		if (FUNCTIONS.has(at.type)) break;
		if (at.type === 'TSEnumMember' || isAsConst(at)) return null;
		if (isClassAttribute(at) && !comparing) return null;
		if (isExportedConstant(at)) return null;
		if (at.type === 'CallExpression' && !callSeen) {
			callSeen = true;
			if (isTranslatorCall(at)) return null;
		}
	}
	if (!comparing) return { value, compared: false };
	const other =
		parent.type === 'SwitchCase'
			? parent.parent?.discriminant
			: parent.left === node
				? parent.right
				: parent.left;
	return isTypeof(other) || value === '' ? null : { value, compared: true };
}

/**
 * Walks a parsed tree, setting `parent` as it goes, and hands every node to `visit`.
 * @param {Node} node
 * @param {Node | undefined} parent
 * @param {Record<string, readonly string[]>} keys
 * @param {(node: Node) => void} visit
 */
function walk(node, parent, keys, visit) {
	node.parent = parent;
	visit(node);
	for (const key of keys[node.type] ?? []) {
		const child = node[key];
		for (const item of Array.isArray(child) ? child : [child])
			if (isNode(item)) walk(item, node, keys, visit);
	}
}

/** @type {(code: string, options: object) => { ast: unknown, visitorKeys?: Record<string, readonly string[]> }} */
const parseTs = ts.parser.parseForESLint;

/** @param {string} file */
function parse(file) {
	const code = readFileSync(file, 'utf8');
	const options = { filePath: file, range: true, loc: true, parser: ts.parser };
	const parsed = file.endsWith('.svelte')
		? svelteParser.parseForESLint(code, options)
		: parseTs(code, options);
	if (!isNode(parsed.ast) || !parsed.visitorKeys) throw new Error(`No AST for ${file}`);
	return { ast: parsed.ast, keys: parsed.visitorKeys };
}

/** @type {Map<string, Map<string, Set<string>>>} */
const indexes = new Map();

/**
 * Every countable literal of at least MIN_REPEATED_LENGTH characters under `root`, with the files it is in.
 * @param {string} root
 * @param {string[]} ignore
 */
function indexOf(root, ignore) {
	const cacheKey = `${root}\0${ignore.join('\0')}`;
	const cached = indexes.get(cacheKey);
	if (cached) return cached;
	/** @type {Map<string, Set<string>>} */
	const index = new Map();
	const files = readdirSync(root, { recursive: true, encoding: 'utf8' })
		.map((name) => `/${name.replaceAll('\\', '/')}`)
		.filter(
			(name) => /\.(ts|js|svelte)$/.test(name) && !ignore.some((part) => name.includes(part))
		);
	for (const name of files) {
		const file = join(root, name);
		let parsed;
		try {
			parsed = parse(file);
		} catch {
			// ESLint reports the parse error when it lints that file.
			continue;
		}
		walk(parsed.ast, undefined, parsed.keys, (node) => {
			const place = classify(node);
			if (!place || place.value.length < MIN_REPEATED_LENGTH) return;
			const holders = index.get(place.value) ?? new Set();
			holders.add(file);
			index.set(place.value, holders);
		});
	}
	indexes.set(cacheKey, index);
	return index;
}

/** @type {import('eslint').Rule.RuleModule} */
const rule = {
	meta: {
		type: 'suggestion',
		schema: [
			{
				type: 'object',
				properties: {
					root: { type: 'string' },
					ignore: { type: 'array', items: { type: 'string' } }
				},
				required: ['root'],
				additionalProperties: false
			}
		],
		messages: {
			compared:
				"Magic string '{{value}}' in a comparison: use an exported UPPER_SNAKE_CASE constant (or an `as const` list) from the module that owns the concept instead (docs/dev/lint-rules.md#magic-strings).",
			repeated:
				"Magic string '{{value}}' also in {{files}} other file(s): use an exported UPPER_SNAKE_CASE constant from the module that owns the concept instead (docs/dev/lint-rules.md#magic-strings)."
		}
	},
	create(context) {
		const { root, ignore = [] } = context.options[0];
		const self = resolve(context.filename);
		return {
			/** @param {import('estree').Literal} literal */
			Literal(literal) {
				/** @type {unknown} */
				const node = literal;
				const place = isNode(node) ? classify(node) : null;
				if (!place) return;
				const { value } = place;
				if (place.compared) {
					context.report({ node: literal, messageId: 'compared', data: { value } });
					return;
				}
				if (value.length < MIN_REPEATED_LENGTH) return;
				const holders = indexOf(resolve(root), ignore).get(value) ?? new Set();
				const others = [...holders].filter((file) => file !== self).length;
				if (others > 0)
					context.report({
						node: literal,
						messageId: 'repeated',
						data: { value, files: String(others) }
					});
			}
		};
	}
};

export default { rules: { 'magic-strings': rule } };
