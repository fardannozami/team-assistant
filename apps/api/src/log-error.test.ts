/** Logs never carry what people wrote. */
import { describe, expect, test } from "bun:test";
import { DrizzleQueryError } from "drizzle-orm/errors";
import { loggableError } from "./lib/log-error.js";

describe("loggableError", () => {
  test("keeps the reason but drops the query's parameters", () => {
    const error = new DrizzleQueryError("insert into t values ($1)", ["gaji saya\n    at rahasia"], new Error("connection refused"));
    expect(error.message).toContain("gaji saya");
    const logged = loggableError(error);
    expect(logged.message).toContain("insert into t");
    expect(logged.cause).toBe("connection refused");
    expect(JSON.stringify(logged)).not.toContain("gaji saya");
  });

  test("a thrown value that is not an error is not logged", () => {
    expect(JSON.stringify(loggableError("gaji saya"))).not.toContain("gaji");
  });
});
