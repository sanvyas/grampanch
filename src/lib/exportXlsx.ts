import type { ReportCol } from "./reportColumns";

export interface XlsxInput {
  title: string; period: string; org: string; lang: "hi" | "en"; cols: ReportCol[]; head: string[]; rows: (string | number | Date | null)[][];
  summary: { label: string; items: [string, number][] }[]; total: number; totalLabel: string; generatedLabel: string;
}

/** Builds a real .xlsx (dates stay dates, header frozen and filterable, plus a Summary sheet). The library loads only when someone exports. */
export async function buildXlsx(i: XlsxInput): Promise<Blob> {
  // @ts-ignore the prebuilt browser bundle has no type declarations
  const mod = await import("exceljs/dist/exceljs.min.js");
  const ExcelJS: any = (mod as any).default ?? mod;
  const wb = new ExcelJS.Workbook(); wb.creator = "Samadhan Desk"; wb.created = new Date();
  const ws = wb.addWorksheet(i.lang === "hi" ? "केस" : "Cases", { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = i.cols.map((c, n) => ({ header: i.head[n], key: c.key, width: c.width }));
  const hr = ws.getRow(1);
  hr.font = { bold: true, color: { argb: "FFFFFFFF" } }; hr.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF2F4A8A" } };
  hr.alignment = { vertical: "middle", wrapText: true }; hr.height = 24;
  for (const r of i.rows) ws.addRow(r);
  i.cols.forEach((c, n) => {
    const col = ws.getColumn(n + 1);
    if (c.kind === "date") col.numFmt = "dd-mmm-yyyy hh:mm";
    col.alignment = { vertical: "top", wrapText: !c.kind };
  });
  if (i.rows.length) ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1 + i.rows.length, column: i.cols.length } };

  const sm = wb.addWorksheet(i.lang === "hi" ? "सारांश" : "Summary");
  sm.columns = [{ width: 34 }, { width: 12 }];
  sm.addRow([i.title]).font = { bold: true, size: 14 };
  sm.addRow([i.org]); sm.addRow([i.period]); sm.addRow([i.generatedLabel]); sm.addRow([]);
  const tr = sm.addRow([i.totalLabel, i.total]); tr.font = { bold: true };
  for (const g of i.summary) {
    sm.addRow([]);
    const h = sm.addRow([g.label]); h.font = { bold: true, color: { argb: "FF2F4A8A" } };
    for (const [k, v] of g.items) sm.addRow([k, v]);
  }
  const buf: ArrayBuffer = await wb.xlsx.writeBuffer();
  return new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}
