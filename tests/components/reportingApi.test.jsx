import { describe, expect, test } from "vitest";
import { buildQueryString } from "../../src/api/reportingApi";

describe("reporting API query parameters", () => {
  test("includes the selected leader in report requests", () => {
    expect(buildQueryString({
      period: "thisMonth",
      leader_id: "leader-1",
    })).toBe("period=thisMonth&leader_id=leader-1");
  });
});
