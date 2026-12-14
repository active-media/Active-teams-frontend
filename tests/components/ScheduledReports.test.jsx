import React from "react";
import { describe, expect, test, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import ScheduledReports from "../../src/Pages/ScheduledReports";
import { getCatalog, getSchedules } from "../../src/api/reportingApi";
import { makeAuthFetch, renderWithProviders } from "./helpers";

vi.mock("../../src/api/reportingApi", () => ({
  createSchedule: vi.fn(),
  deleteSchedule: vi.fn(),
  getCatalog: vi.fn(),
  getSchedules: vi.fn(),
  updateSchedule: vi.fn(),
}));

describe("ScheduledReports recipients", () => {
  test("renders fetched users in the recipient autocomplete", async () => {
    getCatalog.mockResolvedValue([
      { report_type: "cells_graph", title: "Cells graph", implemented: true },
    ]);
    getSchedules.mockResolvedValue([]);

    const authFetch = makeAuthFetch([
      {
        method: "GET",
        url: "/admin/users",
        data: {
          users: [{
            id: "user-1",
            name: "Jane",
            surname: "Doe",
            email: "jane@example.test",
            role: "admin",
          }],
        },
      },
    ]);

    renderWithProviders(<ScheduledReports />, { authFetch });
    await userEvent.click(await screen.findByRole("button", { name: "New schedule" }));

    const recipients = await screen.findByRole("combobox", { name: "Recipients" });
    await userEvent.click(recipients);

    const userOption = await screen.findByRole("option", {
      name: /Jane Doe jane@example\.test/,
    });
    await userEvent.click(userOption);

    expect(recipients).toHaveValue("Jane Doe (jane@example.test)");
  });

  test("offers the fixed schedule time options", async () => {
    getCatalog.mockResolvedValue([
      { report_type: "cells_graph", title: "Cells graph", implemented: true },
    ]);
    getSchedules.mockResolvedValue([]);

    const authFetch = makeAuthFetch([
      { method: "GET", url: "/admin/users", data: { users: [] } },
    ]);

    renderWithProviders(<ScheduledReports />, { authFetch });
    await userEvent.click(await screen.findByRole("button", { name: "New schedule" }));

    const time = await screen.findByRole("combobox", { name: "Time" });
    expect(time).toHaveTextContent("8:00");
    await userEvent.click(time);

    for (const label of ["8:00", "12:00", "18:00", "22:00"]) {
      expect(await screen.findByRole("option", { name: label })).toBeInTheDocument();
    }

    await userEvent.click(screen.getByRole("option", { name: "18:00" }));
    expect(time).toHaveTextContent("18:00");
  });
});
