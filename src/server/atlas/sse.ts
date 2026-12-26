/**
 * Minimal SSE helpers for the Atlas chat endpoint.
 *
 * We do NOT use Vercel's `streamingTextResponse` / `OpenAIStream`
 * helpers because they're tailored to OpenAI's chunk format. Atlas
 * streams a discriminated-union of event types (text_delta,
 * tool_use_start, tool_use_end, usage, done, error), each with its
 * own data shape. A small custom encoder handles this clean.
 */

export type AtlasStreamEventType =
  | 'meta'
  | 'text_delta'
  | 'tool_use_start'
  | 'tool_use_end'
  | 'usage'
  | 'done'
  | 'error';

export interface AtlasStreamEvent<T = unknown> {
  type: AtlasStreamEventType;
  data: T;
}

const textEncoder = new TextEncoder();

/** Encode a single SSE frame to a UTF-8 Uint8Array. */
export function encodeEvent(type: AtlasStreamEventType, data: unknown): Uint8Array {
  const payload = `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
  return textEncoder.encode(payload);
}

/**
 * Wrap an async generator of AtlasStreamEvent into a ReadableStream
 * suitable for `new Response(stream, { headers: { 'Content-Type': 'text/event-stream' } })`.
 */
export function createSSEStream(
  generator: AsyncGenerator<AtlasStreamEvent, void, unknown>,
  opts?: { onCancel?: () => void },
): ReadableStream<Uint8Array> {
  let closed = false;
  const safeEnqueue = (
    controller: ReadableStreamDefaultController<Uint8Array>,
    chunk: Uint8Array,
  ) => {
    if (closed) return false;
    try {
      controller.enqueue(chunk);
      return true;
    } catch {
      closed = true;
      return false;
    }
  };
  const safeClose = (controller: ReadableStreamDefaultController<Uint8Array>) => {
    if (closed) return;
    closed = true;
    try {
      controller.close();
    } catch {
      // Stream already closed or cancelled by client
    }
  };

  return new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        for await (const evt of generator) {
          if (closed) break;
          if (!safeEnqueue(controller, encodeEvent(evt.type, evt.data))) {
            try {
              opts?.onCancel?.();
            } catch {
              // Ignore cancel callback errors
            }
            await generator.return().catch(() => {});
            break;
          }
        }
      } catch (err) {
        // Surface unhandled errors as a final 'error' event so the
        // client knows the stream died with a reason.
        if (!closed) {
          const message = err instanceof Error ? err.message : String(err);
          safeEnqueue(
            controller,
            encodeEvent('error', { code: 'STREAM_ERROR', message, retriable: false }),
          );
        }
      } finally {
        safeClose(controller);
      }
    },
    cancel() {
      closed = true;
      try {
        opts?.onCancel?.();
      } catch {
        // Ignore cancel callback errors
      }
      void generator.return().catch(() => {});
    },
  });
}

export const SSE_HEADERS: Record<string, string> = {
  'Content-Type': 'text/event-stream',
  'Cache-Control': 'no-cache, no-transform',
  'X-Accel-Buffering': 'no', // disable nginx buffering — critical for live streaming
  Connection: 'keep-alive',
};
