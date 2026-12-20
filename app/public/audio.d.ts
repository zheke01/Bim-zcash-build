export function cueFor(previous: unknown, current: unknown): string | null;
export function installAudio(button: unknown): {
  refresh(): void;
  transition(previous: unknown, current: unknown): void;
  tick(turnId: string | null, remainingMs: number): void;
};
