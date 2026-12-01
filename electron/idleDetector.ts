/**
 * FNV-1a 32-bit visible-buffer fingerprinting + TUI idle/settling detector.
 *
 * Clean-room technique: strip ANSI control sequences from the recent terminal
 * output, hash the visible tail with FNV-1a, and consider the terminal
 * "settled" once that hash stays unchanged for `idleThresholdMs`.
 * Works for full-screen TUIs (Claude Code, Codex, agy...) that keep redrawing
 * spinners while busy, where a simple "no output" timer would never fire.
 */

export const FNV1A_32_OFFSET_BASIS = 0x811c9dc5;
export const FNV1A_32_PRIME = 0x01000193;

export type ActivityState = 'busy' | 'settled';

export function fnv1a32(input: string): number {
  let hash = FNV1A_32_OFFSET_BASIS;
  const bytes = Buffer.from(input, 'utf8');
  for (let i = 0; i < bytes.length; i++) {
    hash ^= bytes[i];
    hash = Math.imul(hash, FNV1A_32_PRIME) >>> 0;
  }
  return hash >>> 0;
}

export function stripAnsi(input: string): string {
  return input
    .replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, '') // OSC
    .replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '') // CSI
    .replace(/\x1b[@-Z\\-_]/g, '') // 2-byte ESC
    .replace(/\r/g, '');
}

export function fingerprintVisibleContent(scrollback: string, maxLines = 48): number {
  const lines = stripAnsi(scrollback).split('\n');
  return fnv1a32(lines.slice(-maxLines).join('\n'));
}

export interface IdleDetectorOptions {
  idleThresholdMs?: number;
  visibleLines?: number;
  onStateChange?: (state: ActivityState, hash: number) => void;
}

export class TerminalIdleDetector {
  private readonly idleThresholdMs: number;
  private readonly visibleLines: number;
  private readonly onStateChange?: (state: ActivityState, hash: number) => void;
  private lastHash = FNV1A_32_OFFSET_BASIS;
  private busy = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private settleWaiters: Array<() => void> = [];

  constructor(options: IdleDetectorOptions = {}) {
    this.idleThresholdMs = Math.max(25, options.idleThresholdMs ?? 900);
    this.visibleLines = Math.max(8, options.visibleLines ?? 48);
    this.onStateChange = options.onStateChange;
  }

  get isBusy(): boolean {
    return this.busy;
  }

  /** Feed the rolling scrollback after each PTY chunk. */
  observe(scrollback: string): { hash: number; changed: boolean } {
    const hash = fingerprintVisibleContent(scrollback, this.visibleLines);
    const changed = hash !== this.lastHash;
    if (changed) {
      this.lastHash = hash;
      this.setBusy();
    }
    return { hash, changed };
  }

  /** Mark activity explicitly (e.g. a prompt was just delivered). */
  markActive(): void {
    this.setBusy();
  }

  /** Resolves the next time the terminal settles. */
  waitForSettle(): Promise<void> {
    return new Promise((resolve) => this.settleWaiters.push(resolve));
  }

  dispose(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const waiters = this.settleWaiters;
    this.settleWaiters = [];
    waiters.forEach((w) => w());
  }

  private setBusy(): void {
    if (!this.busy) {
      this.busy = true;
      this.onStateChange?.('busy', this.lastHash);
    }
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      this.busy = false;
      this.onStateChange?.('settled', this.lastHash);
      const waiters = this.settleWaiters;
      this.settleWaiters = [];
      waiters.forEach((w) => w());
    }, this.idleThresholdMs);
    this.timer.unref?.();
  }
}
