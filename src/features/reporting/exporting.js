import * as XLSX from "xlsx";

function reportFilename(type, format, envelope, params = {}) {
  const period = envelope?.meta?.period || {};
  const start = period.start || params.start_date || params.period || new Date().toISOString().slice(0, 10);
  const end = period.end || params.end_date;
  return `${type}_${start}${end ? `_${end}` : ""}.${format}`;
}

function escapeCsvValue(value) {
  const text = value == null ? "" : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function buildCsv(envelope) {
  return (envelope.tables || []).map((table) => {
    const labels = table.columns.map((column) => escapeCsvValue(column.label)).join(",");
    const rows = (table.rows || []).map((row) => (
      table.columns.map((column) => escapeCsvValue(row[column.key])).join(",")
    ));
    return [table.title, labels, ...rows].join("\n");
  }).join("\n\n");
}

function buildXlsx(envelope) {
  const workbook = XLSX.utils.book_new();
  for (const table of envelope.tables || []) {
    const rows = [
      table.columns.map((column) => column.label),
      ...(table.rows || []).map((row) => table.columns.map((column) => row[column.key] ?? "")),
    ];
    const sheetName = (table.key || table.title || "Report").slice(0, 31);
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), sheetName);
  }
  const output = XLSX.write(workbook, { type: "array", bookType: "xlsx" });
  return new Blob([output], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

/** Build a CSV/XLSX blob from an already-fetched (and possibly filtered) report envelope. */
export function buildEnvelopeExport(envelope, type, format, params = {}) {
  const blob = format === "csv"
    ? new Blob([buildCsv(envelope)], { type: "text/csv;charset=utf-8" })
    : buildXlsx(envelope);
  return { blob, filename: reportFilename(type, format, envelope, params) };
}
