/**
 * Fault-tolerant NDJSON framer for the Main <-> Rust Core Daemon stdio link.
 * One JSON object per line (LF or CRLF). Malformed lines are reported but do
 * not corrupt subsequent frames; oversized frames are rejected.
 */

export const DEFAULT_MAX_FRAME_BYTES = 16 * 1024 * 1024;

export interface FramerPushResult<T> {
  frames: T[];
  errors: Array<{ line: string; error: Error }>;
}

export class SafeRpcFramer<T = Record<string, unknown>> {
  private buffer = '';

  constructor(private readonly maxFrameBytes = DEFAULT_MAX_FRAME_BYTES) {}

  static encode(frame: unknown): string {
    return `${JSON.stringify(frame)}\n`;
  }

  push(chunk: string | Buffer): FramerPushResult<T> {
    this.buffer += typeof chunk === 'string' ? chunk : chunk.toString('utf8');
    const frames: T[] = [];
    const errors: Array<{ line: string; error: Error }> = [];

    let idx = this.buffer.indexOf('\n');
    while (idx !== -1) {
      const raw = this.buffer.slice(0, idx);
      this.buffer = this.buffer.slice(idx + 1);
      if (Buffer.byteLength(raw, 'utf8') > this.maxFrameBytes) {
        errors.push({ line: raw.slice(0, 200), error: new Error(`NDJSON frame exceeds ${this.maxFrameBytes} bytes`) });
      } else {
        const trimmed = raw.trim();
        if (trimmed) {
          try {
            frames.push(JSON.parse(trimmed) as T);
          } catch (err) {
            errors.push({ line: trimmed.slice(0, 200), error: err instanceof Error ? err : new Error(String(err)) });
          }
        }
      }
      idx = this.buffer.indexOf('\n');
    }

    if (Buffer.byteLength(this.buffer, 'utf8') > this.maxFrameBytes) {
      errors.push({ line: this.buffer.slice(0, 200), error: new Error('Incomplete NDJSON frame exceeds limit') });
      this.buffer = '';
    }
    return { frames, errors };
  }

  pending(): string {
    return this.buffer;
  }

  reset(): void {
    this.buffer = '';
  }
}
