// untested: browser wiring of uniform-form.ts and uniform-call.ts; e2e/gift-stock-uniform.spec.ts drives it
import {
	answerUniform,
	backToOriginal,
	cancelUniform,
	startUniform,
	UNIFORM_IDLE,
	type UniformState
} from './uniform-form';
import { postUniform, type UniformCallDeps } from './uniform-call';

/** The rewrite of one open form's description; `field` is the text it reads and replaces. */
export class UniformRewrite {
	state = $state.raw<UniformState>(UNIFORM_IDLE);
	online = $state(true);
	#field: { read(): string; write(text: string): void };
	#call: AbortController | null = null;
	#read: UniformCallDeps['read'];

	constructor(field: { read(): string; write(text: string): void }, read: UniformCallDeps['read']) {
		this.#field = field;
		this.#read = read;
	}

	/** What the device says of its connection. */
	watch(): void {
		this.online = navigator.onLine;
	}

	/** A form opened or closed: whatever ran is given up. */
	reset(): void {
		this.#call?.abort();
		this.#call = null;
		this.state = UNIFORM_IDLE;
	}

	async start(): Promise<void> {
		const started = startUniform(this.state, this.#field.read());
		this.state = started.state;
		this.#field.write(started.text);
		if (!started.call) return;
		this.#call = new AbortController();
		const answer = await postUniform(
			{ fetch: (url, init) => fetch(url, init), read: this.#read },
			started.text,
			this.#call.signal
		);
		if (answer === null) return;
		const taken = answerUniform(this.state, this.#field.read(), answer);
		this.state = taken.state;
		this.#field.write(taken.text);
	}

	cancel(): void {
		if (this.state.phase !== 'working') return;
		this.#call?.abort();
		this.state = cancelUniform(this.state);
	}

	back(): void {
		const restored = backToOriginal(this.state, this.#field.read());
		this.state = restored.state;
		this.#field.write(restored.text);
	}
}
