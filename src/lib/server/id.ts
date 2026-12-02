import { ulid } from 'ulid';

// IdGenerator port, injected wherever logic needs a new id (docs/dev/08 §8.3); production wires `ulidGenerator` (sortable, docs/dev/03 §3.1), tests a fake.

export interface IdGenerator {
	next(): string;
}

export const ulidGenerator: IdGenerator = {
	next: () => ulid()
};
