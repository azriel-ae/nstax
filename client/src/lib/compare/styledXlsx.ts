import JSZip from "jszip";

// Penulis .xlsx kecil yang menghasilkan tabel RAPI (judul, header berwarna, border tipis, baris selang-seling, freeze header, filter,
// lebar kolom otomatis, format angka ribuan). SheetJS edisi komunitas tidak bisa menulis gaya sel, dan proyek ini sudah memakai JSZip,
// jadi berkas dirakit langsung dari XML (SpreadsheetML) tanpa menambah dependensi.

export type XCell = string | number | null;
export type ColKind = "text" | "textforced" | "center" | "wrap" | "int" | "dec" | "intc" | "delta" | "deltadec";
export type Tone = "ok" | "diff" | "onlyA" | "onlyB" | "dup" | "review";

export type TableSpec = {
  header: string[];
  rows: XCell[][];
  kinds: ColKind[];
  /** warna sel status per baris (opsional) pada kolom toneCol */
  tones?: (Tone | null)[];
  toneCol?: number;
};
export type SheetSpec = {
  name: string;
  title: string;
  subtitle?: string;
  /** pasangan label/nilai di atas tabel (lembar ringkasan) */
  kv?: Array<[string, XCell]>;
  table?: TableSpec;
  /** jumlah kolom paling kiri yang ikut dibekukan saat digulir ke kanan */
  freezeCols?: number;
  tab?: string;
};

// ───────────── palet ─────────────
const NAVY = "1F3A5F", BAND = "EAF0F7", ZEBRA = "F5F8FC", LINE = "D0D7DE", LABEL = "E8EEF5", INK = "1F2933", MUTED = "5B6B7B";
const TONES: Record<Tone, { fill: string; font: string }> = {
  ok: { fill: "C6EFCE", font: "006100" },
  diff: { fill: "FFEB9C", font: "7F6000" },
  onlyA: { fill: "FFC7CE", font: "9C0006" },
  onlyB: { fill: "DDEBF7", font: "1F4E79" },
  dup: { fill: "E4DFEC", font: "5B3F86" },
  review: { fill: "FCE4D6", font: "833C0B" },
};

// ───────────── registri gaya ─────────────
type St = { bold?: boolean; italic?: boolean; size?: number; color?: string; fill?: string; h?: "left" | "center" | "right"; wrap?: boolean; fmt?: string; border?: boolean };
class Styles {
  private fonts: string[] = [];
  private fills: string[] = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'];
  private fmts: string[] = [];
  private xfs: string[] = [];
  private cache = new Map<string, number>();
  constructor() { this.id({}); }
  private font(s: St): number {
    const x = `<font>${s.bold ? "<b/>" : ""}${s.italic ? "<i/>" : ""}<sz val="${s.size ?? 10}"/><color rgb="FF${s.color ?? INK}"/><name val="Arial"/><family val="2"/></font>`;
    let i = this.fonts.indexOf(x); if (i < 0) { i = this.fonts.length; this.fonts.push(x); } return i;
  }
  private fill(c?: string): number {
    if (!c) return 0;
    const x = `<fill><patternFill patternType="solid"><fgColor rgb="FF${c}"/><bgColor indexed="64"/></patternFill></fill>`;
    let i = this.fills.indexOf(x); if (i < 0) { i = this.fills.length; this.fills.push(x); } return i;
  }
  private fmt(code?: string): number {
    if (!code) return 0;
    if (code === "0") return 1;
    if (code === "#,##0") return 3;
    if (code === "@") return 49;
    let i = this.fmts.indexOf(code); if (i < 0) { i = this.fmts.length; this.fmts.push(code); } return 164 + i;
  }
  id(s: St): number {
    const k = JSON.stringify(s);
    const hit = this.cache.get(k); if (hit !== undefined) return hit;
    const al = `<alignment${s.h ? ` horizontal="${s.h}"` : ""} vertical="center"${s.wrap ? ' wrapText="1"' : ""}/>`;
    const f = this.fmt(s.fmt);
    const x = `<xf numFmtId="${f}" fontId="${this.font(s)}" fillId="${this.fill(s.fill)}" borderId="${s.border ? 1 : 0}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">${al}</xf>`;
    const i = this.xfs.length; this.xfs.push(x); this.cache.set(k, i); return i;
  }
  xml(): string {
    const side = (n: string) => `<${n} style="thin"><color rgb="FF${LINE}"/></${n}>`;
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">`
      + (this.fmts.length ? `<numFmts count="${this.fmts.length}">${this.fmts.map((c, i) => `<numFmt numFmtId="${164 + i}" formatCode="${esc(c)}"/>`).join("")}</numFmts>` : "")
      + `<fonts count="${this.fonts.length}">${this.fonts.join("")}</fonts>`
      + `<fills count="${this.fills.length}">${this.fills.join("")}</fills>`
      + `<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border>${side("left")}${side("right")}${side("top")}${side("bottom")}<diagonal/></border></borders>`
      + `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>`
      + `<cellXfs count="${this.xfs.length}">${this.xfs.join("")}</cellXfs>`
      + `<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  }
}

// ───────────── util XML ─────────────
const BAD_XML = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g;
const esc = (s: string) => s.replace(BAD_XML, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const colName = (i: number): string => { let n = i + 1, s = ""; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
const ref = (r: number, c: number) => `${colName(c)}${r + 1}`;
const len = (v: XCell) => (v === null ? 0 : typeof v === "number" ? (Number.isInteger(v) ? v.toLocaleString("en-US").length : v.toFixed(2).length + 2) : Math.max(...v.split(/\r?\n/).map((x) => x.length), 0));

/** Nama sheet Excel: ≤ 31 karakter, tanpa karakter terlarang, unik. */
export function safeSheetName(raw: string, used: Set<string>): string {
  let n = raw.replace(/[\\/?*[\]:]/g, "-").replace(/^'+|'+$/g, "").replace(/\s+/g, " ").trim() || "Sheet";
  if (n.length > 31) n = n.slice(0, 30).trimEnd() + "…";
  let out = n, k = 2;
  while (used.has(out.toLowerCase())) { const suf = ` (${k++})`; out = n.slice(0, 31 - suf.length) + suf; }
  used.add(out.toLowerCase());
  return out;
}

type Placed = { v: XCell; s: number };

function buildSheet(spec: SheetSpec, st: Styles, selected: boolean, idx: number): { xml: string; filter?: string; titles?: string } {
  const t = spec.table, kv = spec.kv;
  const nCols = Math.max(t ? t.header.length : 0, kv ? 2 : 0, 2);
  const grid: Placed[][] = [];
  const heights = new Map<number, number>();
  const put = (r: number, c: number, v: XCell, s: number) => { (grid[r] ??= [])[c] = { v, s }; };
  const empty = st.id({});

  // judul + subjudul (pita berwarna selebar tabel)
  const sTitle = st.id({ bold: true, size: 14, color: "FFFFFF", fill: NAVY, h: "left" });
  const sSub = st.id({ italic: true, size: 9, color: MUTED, fill: BAND, h: "left" });
  for (let c = 0; c < nCols; c++) { put(0, c, c === 0 ? spec.title : null, sTitle); put(1, c, c === 0 ? (spec.subtitle ?? "") : null, sSub); }
  heights.set(0, 30); heights.set(1, 18);
  let r = 2;

  // blok label/nilai
  const colMax = new Array<number>(nCols).fill(0);
  const colCap = new Array<number>(nCols).fill(48);
  if (kv && kv.length) {
    r++; // baris kosong pemisah
    const sLab = st.id({ bold: true, fill: LABEL, h: "left", border: true, wrap: true });
    kv.forEach(([k, v]) => {
      put(r, 0, k, sLab);
      const isNum = typeof v === "number";
      const fmt = isNum ? (Number.isInteger(v as number) ? "#,##0" : "#,##0.00##") : undefined;
      put(r, 1, v, st.id({ h: "left", border: true, wrap: !isNum, fmt }));
      colMax[0] = Math.max(colMax[0], len(k)); colMax[1] = Math.max(colMax[1], len(v));
      r++;
    });
    colCap[0] = 46; colCap[1] = 72;
  }

  let filter: string | undefined, titles: string | undefined, headerRow = -1;
  if (t) {
    if (kv && kv.length) r++;
    headerRow = r;
    const sHead = st.id({ bold: true, color: "FFFFFF", fill: NAVY, h: "center", wrap: true, border: true });
    t.header.forEach((h, c) => { put(r, c, h, sHead); colMax[c] = Math.max(colMax[c], Math.min(len(h) + 4, 30)); });
    const hl = Math.max(...t.header.map((h, c) => Math.ceil((len(h) + 2) / Math.max(8, Math.min(48, Math.max(colMax[c], 8))))), 1);
    heights.set(r, Math.min(15 * hl + 9, 84));
    r++;
    const first = r;
    t.rows.forEach((row, i) => {
      const z = i % 2 === 1 ? ZEBRA : undefined;
      t.header.forEach((_, c) => {
        const v = row[c] ?? null, k = t.kinds[c] ?? "text";
        let s: St = { fill: z, border: true, h: "left" };
        if (k === "center") s = { ...s, h: "center" };
        else if (k === "wrap") s = { ...s, wrap: true };
        else if (k === "textforced") s = { ...s, fmt: "@" };
        else if (k === "int") s = { ...s, h: "right", fmt: "#,##0" };
        else if (k === "intc") s = { ...s, h: "center", fmt: "#,##0" };
        else if (k === "dec") s = { ...s, h: "right", fmt: "#,##0.00" };
        else if (k === "delta") s = { ...s, h: "right", fmt: "#,##0;[Red]-#,##0" };
        else if (k === "deltadec") s = { ...s, h: "right", fmt: "#,##0.00;[Red]-#,##0.00" };
        if (typeof v === "number" && (k === "text" || k === "textforced" || k === "wrap")) s = { ...s, h: "right" };
        const tone = t.toneCol === c ? t.tones?.[i] : null;
        if (tone) s = { ...s, bold: true, h: "center", fill: TONES[tone].fill, color: TONES[tone].font, wrap: true };
        put(r, c, v, st.id(s));
        colMax[c] = Math.max(colMax[c], len(v));
        if (k === "wrap") colCap[c] = 56;
      });
      r++;
    });
    if (t.rows.length && !(kv && kv.length)) filter = `${ref(headerRow, 0)}:${ref(r - 1, t.header.length - 1)}`; // lembar ringkasan: tanpa filter/pembekuan
    if (!(kv && kv.length)) titles = `$${headerRow + 1}:$${headerRow + 1}`;
    void first;
  }

  const widths = colMax.map((m, c) => Math.max(8, Math.min(colCap[c], Math.ceil(m * 1.1) + 2)));
  const lastRow = Math.max(r - 1, 1);

  let sheetData = "";
  for (let i = 0; i <= lastRow; i++) {
    const row = grid[i];
    const ht = heights.get(i);
    let cells = "";
    if (row) {
      for (let c = 0; c < row.length; c++) {
        const p = row[c];
        if (!p) continue;
        const a = ref(i, c);
        if (p.v === null || p.v === "") cells += `<c r="${a}" s="${p.s}"/>`;
        else if (typeof p.v === "number") cells += Number.isFinite(p.v) ? `<c r="${a}" s="${p.s}"><v>${p.v}</v></c>` : `<c r="${a}" s="${p.s}"/>`;
        else cells += `<c r="${a}" s="${p.s}" t="inlineStr"><is><t xml:space="preserve">${esc(p.v.length > 32000 ? p.v.slice(0, 32000) : p.v)}</t></is></c>`;
      }
    }
    sheetData += `<row r="${i + 1}"${ht ? ` ht="${ht}" customHeight="1"` : ""}>${cells}</row>`;
  }

  const fc = Math.max(0, Math.min(spec.freezeCols ?? 0, nCols - 1));
  const pane = t && t.rows.length && !(kv && kv.length)
    ? `<pane${fc ? ` xSplit="${fc}"` : ""} ySplit="${headerRow + 1}" topLeftCell="${ref(headerRow + 1, fc)}" activePane="${fc ? "bottomRight" : "bottomLeft"}" state="frozen"/>`
      + (fc ? `<selection pane="topRight"/><selection pane="bottomLeft"/><selection pane="bottomRight" activeCell="${ref(headerRow + 1, fc)}" sqref="${ref(headerRow + 1, fc)}"/>` : `<selection pane="bottomLeft" activeCell="${ref(headerRow + 1, 0)}" sqref="${ref(headerRow + 1, 0)}"/>`)
    : "";
  void empty;
  const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">`
    + `<sheetPr>${spec.tab ? `<tabColor rgb="FF${spec.tab}"/>` : ""}<pageSetUpPr fitToPage="1"/></sheetPr>`
    + `<dimension ref="A1:${ref(lastRow, nCols - 1)}"/>`
    + `<sheetViews><sheetView${selected ? ' tabSelected="1"' : ""} showGridLines="0" workbookViewId="0">${pane}</sheetView></sheetViews>`
    + `<sheetFormatPr defaultRowHeight="15"/>`
    + `<cols>${widths.map((w, c) => `<col min="${c + 1}" max="${c + 1}" width="${w}" customWidth="1"/>`).join("")}</cols>`
    + `<sheetData>${sheetData}</sheetData>`
    + (filter ? `<autoFilter ref="${filter}"/>` : "")
    + `<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/>`
    + `<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>`
    + `</worksheet>`;
  void idx;
  return { xml, filter, titles };
}

/** Rakit seluruh workbook → byte .xlsx. */
export async function buildXlsx(sheets: SheetSpec[]): Promise<Uint8Array> {
  const st = new Styles();
  const built = sheets.map((s, i) => buildSheet(s, st, i === 0, i));
  const zip = new JSZip();
  zip.file("[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`);
  zip.file("_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
  zip.file("xl/_rels/workbook.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`);
  const q = (n: string) => `'${n.replace(/'/g, "''")}'`;
  const names: string[] = [];
  built.forEach((b, i) => {
    if (b.titles) names.push(`<definedName name="_xlnm.Print_Titles" localSheetId="${i}">${esc(q(sheets[i].name))}!${b.titles}</definedName>`);
    if (b.filter) { const [a, z] = b.filter.split(":"); const abs = (x: string) => x.replace(/^([A-Z]+)(\d+)$/, "$$$1$$$2"); names.push(`<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">${esc(q(sheets[i].name))}!${abs(a)}:${abs(z)}</definedName>`); }
  });
  zip.file("xl/workbook.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView xWindow="0" yWindow="0" windowWidth="24000" windowHeight="12000" activeTab="0"/></bookViews><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets>${names.length ? `<definedNames>${names.join("")}</definedNames>` : ""}</workbook>`);
  zip.file("xl/styles.xml", st.xml());
  built.forEach((b, i) => zip.file(`xl/worksheets/sheet${i + 1}.xml`, b.xml));
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}

export const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
export async function downloadXlsx(sheets: SheetSpec[], filename: string): Promise<void> {
  const bytes = await buildXlsx(sheets);
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: XLSX_MIME }));
  const a = document.createElement("a"); a.href = url; a.download = filename.endsWith(".xlsx") ? filename : `${filename}.xlsx`; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
