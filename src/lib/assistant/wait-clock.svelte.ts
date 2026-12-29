import { deviceClock } from '../dates/device-clock.svelte';

/** The status line's elapsed time moves on once a second. */
const TICK_MS = 1000;

/** How long the current wait has run, for the line that says so. */
export class WaitClock {
	#startedAt = 0;
	#now = $state(0);
	#ticker: ReturnType<typeof setInterval> | undefined;

	get elapsed(): number {
		return this.#now - this.#startedAt;
	}

	start(): void {
		this.stop();
		this.#startedAt = deviceClock.now();
		this.#now = this.#startedAt;
		this.#ticker = setInterval(() => (this.#now = deviceClock.now()), TICK_MS);
	}

	stop(): void {
		clearInterval(this.#ticker);
		this.#ticker = undefined;
	}
}
