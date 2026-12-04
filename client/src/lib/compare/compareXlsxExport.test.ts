import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import type { TableData } from "./compareTable";
import { autoDetectConfig, buildExport, compareFiles } from "./compareFilesEngine";
import { LIST_CATEGORIES, buildCategoryExport, buildCategoryList } from "./compareCategoryLists";
import { allListsWorkbook, categoryWorkbook, displayNames, listFileName, localizeCategoryTable, localizeExportData, localizeText, resultFileName, resultWorkbook } from "./compareXlsxExport";
import { buildXlsx, safeSheetName } from "./styledXlsx";

const tbl = (headers: string[], rows: string[][]): TableData => ({
  headers, rows, sourceRows: rows.map((_, i) => i + 2), headerRow: 1, headerAuto: true, sheetName: null, delimiter: ",", delimiterAuto: true,
  blankRows: 0, repeatedHeaders: 0, warnings: [],
});
const A = tbl(["No Struk", "Tanggal", "Total", "Kosong"], [["S1", "2026-11-01", "100", ""], ["S2", "2026-11-01", "200", ""], ["S3", "2026-11-02", "300", ""]]);
const B = tbl(["No Struk", "Tanggal", "Total"], [["S1", "2026-11-01", "100"], ["S2", "2026-11-01", "250"], ["S9", "2026-11-03", "90"]]);
const names = { a: "P_COMMAND  INTEGREATOR.xlsx", b: "Report Ah Bang 2026-11.xlsx" };
const run = async () => compareFiles(A, B, autoDetectConfig(A, B));

describe("export Bandingkan 2 File memakai nama asli file", () => {
  it("localizeText mengganti File A/B (besar/kecil) dengan nama tanpa ekstensi", () => {
    expect(localizeText("Hanya di File A, HANYA DI FILE B", names)).toBe("Hanya di P_COMMAND INTEGREATOR, HANYA DI Report Ah Bang 2026-11");
  });
  it("dua file bernama sama diberi penanda (A)/(B)", () => {
    expect(displayNames({ a: "x.xlsx", b: "x.csv" })).toEqual({ a: "x (A)", b: "x (B)" });
  });
  it("nama berkas unduhan tidak mengandung 'File A/B' dan bebas karakter terlarang", () => {
    for (const c of [...LIST_CATEGORIES, "ALL" as const]) {
      const n = listFileName(c, { a: 'a/b:c?.xlsx', b: "B*.csv" }, "2026-12-02");
      expect(n).not.toMatch(/file [ab]/i);
      expect(n).not.toMatch(/[\\/:*?"<>|]/);
    }
    expect(listFileName("ONLY_A", names, "2026-12-02")).toBe("Hanya di P_COMMAND INTEGREATOR (tidak ada di Report Ah Bang 2026-11) 2026-12-02");
    expect(resultFileName(names, "2026-12-02")).toBe("Hasil bandingkan - P_COMMAND INTEGREATOR vs Report Ah Bang 2026-11 2026-12-02");
  });
  it("tabel daftar: Sumber File = nama asli; kolom data sumber tidak diubah", async () => {
    const res = await run();
    const l = buildCategoryList(res, A, B, "ONLY_A");
    const ex = localizeCategoryTable(buildCategoryExport(l, A, B), names);
    const si = ex.header.indexOf("Sumber File"), ai = ex.header.indexOf("Alasan");
    expect(ex.rows[0][si]).toBe(names.a);
    expect(ex.rows[0][ai]).toBe("Tidak ditemukan di Report Ah Bang 2026-11");
    expect(ex.rows[0][ex.header.indexOf("Total")]).toBe("300");
  });
  it("ringkasan hasil: 'File A/B' menjadi nama file asli", async () => {
    const res = await run();
    const loc = localizeExportData(buildExport(res, A, B, names), names);
    expect(loc.summary[0]).toEqual(["File pertama", names.a]);
    expect(loc.summary[1]).toEqual(["File kedua", names.b]);
    expect(loc.summary.some(([k]) => /file [ab]/i.test(k))).toBe(false);
    expect(loc.header.some((h) => /file [ab]/i.test(h))).toBe(false);
  });
  it("workbook: nama sheet memakai nama file, kolom kosong dibuang, angka nominal jadi angka", async () => {
    const res = await run();
    const lists = Object.fromEntries(LIST_CATEGORIES.map((c) => [c, buildCategoryList(res, A, B, c)])) as never;
    const one = categoryWorkbook(buildCategoryList(res, A, B, "ONLY_A"), A, B, names, "x");
    expect(one.map((s) => s.name)).toEqual(["Ringkasan", "Hanya di P_COMMAND INTEGREATOR"]);
    const t = one[1].table!;
    expect(t.header).not.toContain("Kosong");
    expect(t.rows[0][t.header.indexOf("Total")]).toBe(300);
    expect(t.kinds[t.header.indexOf("Nomor Struk")]).toBe("textforced");
    const all = allListsWorkbook(lists, A, B, names, "x");
    expect(all.every((s) => !/file [ab]/i.test(s.name))).toBe(true);
    const out = resultWorkbook(buildExport(res, A, B, names), names, "x");
    expect(out.map((s) => s.name)).toContain("Hasil");
    const hasil = out.find((s) => s.name === "Hasil")!.table!;
    expect(hasil.tones!.some((x) => x === "onlyA")).toBe(true); // warna dibaca dari status asli
  });
  it("buildXlsx menghasilkan paket xlsx valid (zip) dengan gaya, freeze, dan filter", async () => {
    const res = await run();
    const bytes = await buildXlsx(categoryWorkbook(buildCategoryList(res, A, B, "ONLY_A"), A, B, names, "x"));
    const zip = await JSZip.loadAsync(bytes);
    expect(Object.keys(zip.files)).toContain("xl/styles.xml");
    const sheet = await zip.file("xl/worksheets/sheet2.xml")!.async("string");
    expect(sheet).toContain("<autoFilter");
    expect(sheet).toContain('state="frozen"');
  });
  it("safeSheetName: ≤ 31 karakter, tanpa karakter terlarang, unik", () => {
    const used = new Set<string>();
    const a = safeSheetName("Hanya di Report/Ah:Bang?* [x] 2026-11-01 - 2026-11-30", used), b = safeSheetName("Hanya di Report/Ah:Bang?* [x] 2026-11-01 - 2026-11-30", used);
    expect(a.length).toBeLessThanOrEqual(31);
    expect(a).not.toMatch(/[\\/?*[\]:]/);
    expect(b).not.toBe(a);
  });
});
