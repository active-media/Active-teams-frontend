import React from "react";
import { describe, expect, test, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";

import Reports from "../../src/Pages/Reports";
import { exportReport, getCatalog, getReport, getReportLeaders } from "../../src/api/reportingApi";
import { makeAuthFetch, renderWithProviders } from "./helpers";

vi.mock("../../src/api/reportingApi", () => ({
  exportReport: vi.fn(),
  generateReport: vi.fn(),
  getCatalog: vi.fn(),
  getReport: vi.fn(),
  getReportLeaders: vi.fn(),
}));

const envelope = {
  meta: { report_type: "twelve_tasks", title: "Twelve Tasks", period: { label: "This month", token: "thisMonth" } },
  kpis: [
    { key: "completed_tasks", label: "Completed Tasks", value: 7, format: "number" },
    { key: "tracked_people", label: "Tracked People", value: 2, format: "number" },
  ],
  tables: [{
    key: "twelve_tasks",
    title: "Twelve Tasks",
    columns: [
      { key: "name", label: "Name", format: null },
      { key: "last_week", label: "Last Week", format: "number" },
      { key: "target", label: "Target", format: "number" },
      { key: "this_week", label: "This Week", format: "number" },
    ],
    rows: [
      { person_id: "p1", name: "Alex Leader", last_week: 1, target: 2, this_week: 3 },
      { person_id: "p2", name: "Bailey Leader", last_week: 2, target: 2, this_week: 4 },
    ],
  }],
  series: [],
};

function renderReports(authFetch, auth, initialEntry = "/reports/twelve_tasks?period=thisMonth") {
  return renderWithProviders(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path="/reports/:reportType" element={<Reports />} />
      </Routes>
    </MemoryRouter>,
    { authFetch, auth },
  );
}

describe("Admin leader filter", () => {
  test("preserves a leader selected in the URL while options load", async () => {
    getCatalog.mockResolvedValue([
      { report_type: "twelve_tasks", title: "Twelve Tasks", implemented: true },
    ]);
    getReport.mockResolvedValue(envelope);
    getReportLeaders.mockResolvedValue([
      { person_id: "leader-1", name: "Alex Leader", email: "alex@example.test" },
    ]);

    renderReports(
      makeAuthFetch(),
      { user: { role: "admin", Organization: "Example Org" } },
      "/reports/twelve_tasks?period=thisMonth&leader_id=leader-1",
    );
    await userEvent.click(await screen.findByRole("combobox", { name: "Leader" }));
    await screen.findByRole("option", { name: "Alex Leader" });

    expect(getReport).toHaveBeenLastCalledWith(
      expect.anything(),
      "twelve_tasks",
      expect.objectContaining({ leader_id: "leader-1" }),
    );
  });

  test("passes the selected leader to report requests", async () => {
    getCatalog.mockResolvedValue([
      { report_type: "twelve_tasks", title: "Twelve Tasks", implemented: true },
    ]);
    getReport.mockResolvedValue(envelope);
    getReportLeaders.mockResolvedValue([
      { person_id: "leader-1", name: "Alex Leader", email: "alex@example.test" },
    ]);

    renderReports(makeAuthFetch(), {
      user: { role: "admin", Organization: "Example Org" },
    });

    await userEvent.click(await screen.findByRole("combobox", { name: "Leader" }));
    await userEvent.click(await screen.findByRole("option", { name: "Alex Leader" }));

    await waitFor(() => {
      expect(getReport).toHaveBeenLastCalledWith(
        expect.anything(),
        "twelve_tasks",
        expect.objectContaining({ leader_id: "leader-1" }),
      );
    });
  });
});

describe("Twelve Tasks gender filter", () => {
  test("filters the initially fetched rows without fetching the report again", async () => {
    getCatalog.mockResolvedValue([
      { report_type: "twelve_tasks", title: "Twelve Tasks", implemented: true },
    ]);
    getReport.mockResolvedValue(envelope);

    const authFetch = makeAuthFetch([{
      method: "GET",
      url: "/cache/people",
      data: {
        success: true,
        is_complete: true,
        cached_data: [
          { _id: "p1", Gender: "Male" },
          { _id: "p2", Gender: "Female" },
        ],
      },
    }]);

    renderReports(authFetch);

    expect(await screen.findByText("Alex Leader")).toBeInTheDocument();
    expect(screen.getByText("Bailey Leader")).toBeInTheDocument();
    const reportCallsBeforeFilter = getReport.mock.calls.length;
    const peopleCallsBeforeFilter = authFetch.mock.calls
      .filter(([url]) => String(url).includes("/cache/people")).length;

    await userEvent.click(screen.getByRole("combobox", { name: "Gender" }));
    await userEvent.click(await screen.findByRole("option", { name: "Male" }));

    await waitFor(() => expect(screen.queryByText("Bailey Leader")).not.toBeInTheDocument());
    expect(screen.getByText("Alex Leader")).toBeInTheDocument();
    expect(getReport).toHaveBeenCalledTimes(reportCallsBeforeFilter);
    expect(authFetch.mock.calls.filter(([url]) => String(url).includes("/cache/people")))
      .toHaveLength(peopleCallsBeforeFilter);
  });

  test("exports only the rows that match the selected gender", async () => {
    getCatalog.mockResolvedValue([
      { report_type: "twelve_tasks", title: "Twelve Tasks", implemented: true },
    ]);
    getReport.mockResolvedValue(envelope);

    const authFetch = makeAuthFetch([{
      method: "GET",
      url: "/cache/people",
      data: {
        success: true,
        is_complete: true,
        cached_data: [
          { _id: "p1", Gender: "Male" },
          { _id: "p2", Gender: "Female" },
        ],
      },
    }]);

    renderReports(authFetch);

    expect(await screen.findByText("Bailey Leader")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("combobox", { name: "Gender" }));
    await userEvent.click(await screen.findByRole("option", { name: "Female" }));
    await waitFor(() => expect(screen.queryByText("Alex Leader")).not.toBeInTheDocument());

    await userEvent.click(screen.getByRole("button", { name: "CSV" }));

    await waitFor(() => expect(URL.createObjectURL).toHaveBeenCalled());
    const exportedBlob = URL.createObjectURL.mock.calls[0][0];
    const exportedText = await exportedBlob.text();
    expect(exportedText).toContain("Bailey Leader");
    expect(exportedText).not.toContain("Alex Leader");
    expect(exportReport).not.toHaveBeenCalled();
  });
});
