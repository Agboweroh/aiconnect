// A streamed HTTP answer read as server sent events, each event's data parsed as JSON, until the OpenAI
// style `[DONE]`. Lines end in LF, CRLF or a lone CR, and an event is the `data:` lines before a blank line,
// joined with a line feed, as the server-sent events standard reads them. A line and a whole stream each have
// a longest length, and the provider's stream is stopped as soon as the reading ends, whether it finished,
// failed or was left by its reader.

// The longest line, in characters. An event of a chat is a few kilobytes at most.
const MAX_LINE_LENGTH = 1_048_576;
// The most a whole stream carries, in characters.
const MAX_STREAM_LENGTH = 67_108_864;

// The finished lines of what was read, and the line still being written. A CR that ends the text waits for the
// next chunk, which may start with the LF of a CRLF.
function linesOf(text: string): { lines: string[]; rest: string } {
  const held = text.endsWith('\r') ? '\r' : '';
  const lines = text.slice(0, text.length - held.length).split(/\r\n|\n|\r/);
  const rest = (lines.pop() ?? '') + held;
  if (lines.some((line) => line.length > MAX_LINE_LENGTH) || rest.length > MAX_LINE_LENGTH) {
    throw new Error('The provider sent a line longer than a stream may carry');
  }
  return { lines, rest };
}

// Collects the data lines of an event and gives the event when a blank line ends it.
class EventReader {
  private data: string[] = [];
  // Set once `[DONE]` was read.
  finished = false;

  // The event a line completes: 'done' for `[DONE]`, an object for a JSON event, or null while an event goes on.
  accept(line: string): Record<string, unknown> | 'done' | null {
    if (line === '') {
      return this.dispatch();
    }
    if (line.startsWith('data:')) {
      const value = line.slice('data:'.length);
      this.data.push(value.startsWith(' ') ? value.slice(1) : value);
    }
    return null;
  }

  private dispatch(): Record<string, unknown> | 'done' | null {
    const data = this.data.join('\n').trim();
    this.data = [];
    if (data === '[DONE]') {
      this.finished = true;
      return 'done';
    }
    return data ? (JSON.parse(data) as Record<string, unknown>) : null;
  }
}

// The lines the end of the stream finishes: a CR that ends the whole stream is a line ending too.
function finalLines(buffer: string): string[] {
  return buffer.endsWith('\r') ? linesOf(`${buffer}\n`).lines : [];
}

// The events the lines complete, up to `[DONE]`, which ends the generator.
function* eventsIn(reader: EventReader, lines: string[]): Generator<Record<string, unknown>> {
  for (const line of lines) {
    const event = reader.accept(line);
    if (event === 'done') {
      return;
    }
    if (event) {
      yield event;
    }
  }
}

export async function* serverSentEvents(response: Response): AsyncGenerator<Record<string, unknown>> {
  if (!response.body) {
    return;
  }
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  const events = new EventReader();
  let buffer = '';
  let read = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) {
        yield* eventsIn(events, finalLines(buffer));
        return;
      }
      read += value.length;
      if (read > MAX_STREAM_LENGTH) {
        throw new Error('The provider sent more than a stream may carry');
      }
      const { lines, rest } = linesOf(buffer + value);
      buffer = rest;
      for (const event of eventsIn(events, lines)) {
        yield event;
      }
      if (events.finished) {
        return;
      }
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}
