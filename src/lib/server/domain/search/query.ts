import { hashtagAt, tagKey } from '../../../hashtags/hashtags';
import { foldForSearch } from '../../../search/fold';

// Each word becomes a prefix match; non-alphanumerics are dropped and all is folded first, so FTS syntax and AND/OR/NOT never leak through and a decomposed accent never splits a word (docs/dev/02 §2.9).

export function toFtsQuery(input: string): string {
	const tokens = foldForSearch(input).match(/[\p{L}\p{N}]+/gu) ?? [];
	return tokens.map((token) => `${token}*`).join(' ');
}

/** The key of the tag when the whole input is one `#tag`, else null (docs/dev/02 §2.20.2). */
export function searchedTag(input: string): string | null {
	const text = input.trim();
	const tag = hashtagAt(text, 0);
	return tag && tag.end === text.length ? tagKey(tag.name) : null;
}
