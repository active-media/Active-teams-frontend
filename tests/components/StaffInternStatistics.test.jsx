import React from "react";
import { afterEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import StaffInternStatistics from "../../src/components/StaffInternStatistics";
import {
  getCurrentWeekDateRange,
  getWeekIdentifierForDate,
} from "../../src/utils/staffIntern";

vi.mock("@mui/icons-material", () => ({
  Download: () => null,
  Search: () => null,
}));
vi.mock("../../src/features/reporting/components/TrendChart", () => ({
  default: () => null,
}));

afterEach(cleanup);

test("selecting a global service loads actuals for its session and service week", async () => {
  const { start } = getCurrentWeekDateRange();
  const fridayDate = new Date(`${start}T12:00:00`);
  fridayDate.setDate(fridayDate.getDate() + 4);
  const friday = [
    fridayDate.getFullYear(),
    String(fridayDate.getMonth() + 1).padStart(2, "0"),
    String(fridayDate.getDate()).padStart(2, "0"),
  ].join("-");
  const sessionId = "00000000-0000-0000-0000-000000000001";
  const targetUrls = [];

  const authFetch = vi.fn(async (url) => {
    if (url.includes("/staff-intern/people")) {
      return { ok: true, json: async () => ({ people: [] }) };
    }
    if (url.includes("/staff-intern/targets")) {
      targetUrls.push(String(url));
      return {
        ok: true,
        json: async () => ({
          week_identifier: getWeekIdentifierForDate(friday),
          services: {},
          targets: [],
        }),
      };
    }
    if (url.includes("/events/eventsdata")) {
      return {
        ok: true,
        json: async () => ({
          events: [{
            session_id: sessionId,
            eventName: "Friday Service",
            date: friday,
            isGlobal: true,
          }],
        }),
      };
    }
    return { ok: false, status: 404, json: async () => ({ detail: "Not found" }) };
  });

  render(
    <StaffInternStatistics
      authFetch={authFetch}
      currentUser={{ role: "admin" }}
      backendUrl="/api"
    />,
  );

  expect(screen.queryByTestId("staff-intern-history")).toBeNull();
  expect(screen.queryByText(/Target vs Actual/)).toBeNull();
  expect(screen.getByText("People (0 unmarked)")).toBeTruthy();

  const select = await screen.findByTestId("global-service-select");
  await waitFor(() => expect(select).not.toBeDisabled());
  fireEvent.mouseDown(screen.getByRole("combobox", { name: "Global service" }));
  fireEvent.click(await screen.findByRole("option", { name: /Friday Service/ }));

  await waitFor(() => {
    expect(targetUrls).toContain(
      `/api/staff-intern/targets?week=${getWeekIdentifierForDate(friday)}` +
      `&session_id=${sessionId}&actuals_service=friday`,
    );
  });
});
