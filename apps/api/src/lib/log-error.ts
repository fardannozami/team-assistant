/**
 * An error as it may appear in the logs of code that handles people's messages. Drizzle puts the
 * query's parameters (so the message itself) on the error, in its text and in its stack: only the
 * name, the text before them, the cause's text and the stack frames are kept.
 */
export function loggableError(error: unknown) {
  if (!(error instanceof Error)) return { name: "NonError" };
  return {
    name: error.name,
    code: (error as { code?: unknown }).code ?? (error.cause as { code?: unknown } | undefined)?.code,
    message: error.message.split(/\r?\nparams:/)[0],
    cause: error.cause instanceof Error ? error.cause.message : undefined,
    frames: error.stack?.split("\n").filter((line) => /^\s+at /.test(line)).slice(0, 15),
  };
}
