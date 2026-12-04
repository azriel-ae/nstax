import type { TableData } from "./compareTable";
import type { ExportData } from "./compareFilesEngine";
import { LIST_CATEGORIES, LIST_HINT, LIST_LABEL, buildCategoryExport, isTextDigits, type Cell, type CategoryList, type CategoryTable, type ListCategory } from "./compareCategoryLists";
import { safeSheetName, type ColKind, type SheetSpec, type Tone, type XCell } from "./styledXlsx";

// Export "Bandingkan 2 File": memakai NAMA ASLI file (bukan "File A"/"File B") di judul, kolom, alasan, nama sheet, dan nama berkas unduhan.
// Hanya lapisan tampilan/ekspor: pencocokan, status, dan angka di compareFilesEngine.ts tidak disentuh.

export type FileNames = { a: string; b: string };

const baseName = (f: string) => f.replace(/\.[^.]+$/, "").replace(/\s+/g, " ").trim() || f.trim() || "file";

/** Nama pendek (tanpa ekstensi) untuk dipakai di dalam kalimat/judul kolom. Bila kedua file bernama sama, diberi penanda (A)/(B). */
export function displayNames(names: FileNames): FileNames {
  const a = baseName(names.a), b = baseName(names.b);
  return a.toLowerCase() === b.toLowerCase() ? { a: `${a} (A)`, b: `${b} (B)` } : { a, b };
}

/** Ganti "File A" / "File B" (huruf besar/kecil apa pun) dengan nama file asli. */
export function localizeText(s: string, names: FileNames): string {
  const d = displayNames(names);
  return s.replace(/\bfile\s*a\b/gi, () => d.a).replace(/\bfile\s*b\b/gi, () => d.b);
}

/** Bagian nama berkas aman untuk Windows/macOS: buang karakter terlarang, rapikan spasi, batasi panjang. */
const part = (s: string, max = 60) => {
  const c = s.replace(/[\\/:*?"<>|\u0000-\u001F]/g, "_").replace(/\s+/g, " ").trim().replace(/[. ]+$/, "");
  return c.length > max ? c.slice(0, max).trimEnd() : c;
};
const fileBase = (s: string) => part(s, 150) || "hasil";

export const listFileName = (cat: ListCategory | "ALL", names: FileNames, date: string): string => {
  const d = displayNames(names), A = part(d.a), B = part(d.b);
  const t = cat === "ONLY_A" ? `Hanya di ${A} (tidak ada di ${B})`
    : cat === "ONLY_B" ? `Hanya di ${B} (tidak ada di ${A})`
    : cat === "DUP" ? `Duplikat - ${A} vs ${B}`
    : cat === "REVIEW" ? `Perlu ditinjau - ${A} vs ${B}`
    : `Semua daftar - ${A} vs ${B}`;
  return fileBase(`${t} ${date}`);
};
export const resultFileName = (names: FileNames, date: string): string => {
  const d = displayNames(names);
  return fileBase(`Hasil bandingkan - ${part(d.a)} vs ${part(d.b)} ${date}`);
};

/** Judul daftar yang memakai nama file asli, mis. "Hanya di P_COMMAND INTEGREATOR". */
export const listTitle = (cat: ListCategory, names: FileNames): string => localizeText(LIST_LABEL[cat], names);
export const listHint = (cat: ListCategory, names: FileNames): string => localizeText(LIST_HINT[cat], names);

// ───────────── lokalisasi data (dipakai CSV maupun Excel) ─────────────
const LEAD_TEXT = new Set(["Alasan", "Keterangan"]);

/** Tabel daftar kategori: kolom "Sumber File" berisi nama file asli, "Alasan"/"Keterangan" memakai nama file asli. Kolom data sumber TIDAK diubah. */
export function localizeCategoryTable(ex: CategoryTable, names: FileNames): CategoryTable {
  const lead = ex.header.indexOf("Keterangan") === 5 ? 6 : 5;
  const rows = ex.rows.map((r): Cell[] => r.map((v, c) => {
    if (c >= lead || typeof v !== "string") return v;
    if (ex.header[c] === "Sumber File") return /^file\s*a$/i.test(v) ? names.a : /^file\s*b$/i.test(v) ? names.b : v;
    return LEAD_TEXT.has(ex.header[c]) ? localizeText(v, names) : v;
  }));
  return { header: ex.header, rows };
}

// kolom hasil yang berisi nilai ASLI dari file sumber → isinya tidak boleh diubah
const RAW_VALUE_COLS = new Set(["Kunci Transaksi", "Nomor Struk", "Nomor Struk Asli", "Nomor Struk Ternormalisasi", "Tanggal", "Kolom", "Nilai File A", "Nilai File B"]);

function localizeTable(header: string[], rows: Cell[][], names: FileNames): { header: string[]; rows: Cell[][] } {
  return {
    header: header.map((h) => localizeText(h, names)),
    rows: rows.map((r) => r.map((v, c): Cell => {
      if (typeof v !== "string" || RAW_VALUE_COLS.has(header[c])) return v;
      if (header[c] === "Sumber") return /^file\s*a$/i.test(v) ? names.a : /^file\s*b$/i.test(v) ? names.b : v;
      return localizeText(v, names);
    })),
  };
}

/** Seluruh hasil perbandingan dengan nama file asli (judul kolom, ringkasan, status, catatan). */
export function localizeExportData(data: ExportData, names: FileNames): ExportData {
  const summary = data.summary.map(([k, v], i): [string, Cell] => {
    if (i === 0 && /^file\s*a$/i.test(k)) return ["File pertama", names.a];
    if (i === 1 && /^file\s*b$/i.test(k)) return ["File kedua", names.b];
    return [localizeText(k, names), typeof v === "string" && /^Catatan \d+$/.test(k) ? localizeText(v, names) : v];
  });
  const main = localizeTable(data.header, data.rows, names), diff = localizeTable(data.diffHeader, data.diffRows, names);
  const pair = localizeTable(data.pairHeader, data.pairRows, names), rev = localizeTable(data.reviewHeader, data.reviewRows, names);
  return { summary, header: main.header, rows: main.rows, diffHeader: diff.header, diffRows: diff.rows, pairHeader: pair.header, pairRows: pair.rows, reviewHeader: rev.header, reviewRows: rev.rows };
}

// ───────────── jenis kolom otomatis ─────────────
// Kolom sumber BERNOMINAL yang tersimpan sebagai teks ("138000") diubah menjadi angka agar rata kanan & berformat ribuan.
// Hanya untuk kolom yang judulnya jelas nominal, dan hanya isi berupa bilangan bulat polos (tanpa nol di depan / tanpa digit panjang).
const AMOUNT_HEADER = /(sub)?total|tax|pajak|ppn|disc|diskon|service|charge|dpp|amount|nominal|harga|price|qty|jumlah|selisih|^net\b|gross|bayar|payment|tip|rounding|pembulatan/i;
// hanya bilangan bulat polos: "1.234" bisa berarti 1234 (format Indonesia), jadi pecahan/ribuan bertitik tidak pernah ditebak
const PLAIN_INT = /^-?(0|[1-9]\d{0,14})$/;

type Prepared = { rows: XCell[][]; kinds: ColKind[] };
function prepare(header: string[], rows: Cell[][], opts: { center?: RegExp; wrap?: RegExp; fixed?: Record<number, ColKind> } = {}): Prepared {
  const out = rows.map((r) => r.slice());
  const kinds = header.map((h, c): ColKind => {
    const fixed = opts.fixed?.[c]; if (fixed) return fixed;
    const vals = out.map((r) => r[c]).filter((v): v is string | number => v !== null && v !== undefined && v !== "");
    const strs = vals.filter((v): v is string => typeof v === "string");
    if (strs.some(isTextDigits)) return "textforced";
    const center = !!opts.center?.test(h), delta = /^selisih/i.test(h);
    if (strs.length === 0 && vals.length > 0) { // semua angka asli
      const dec = vals.some((v) => !Number.isInteger(v as number));
      return center ? "intc" : delta ? (dec ? "deltadec" : "delta") : dec ? "dec" : "int";
    }
    if (vals.length > 0 && AMOUNT_HEADER.test(h) && strs.some((s) => PLAIN_INT.test(s.trim()))) {
      // bilangan bulat polos → angka; isi lain di kolom yang sama (mis. "116 | 116" untuk duplikat) tetap teks apa adanya
      out.forEach((r) => { const v = r[c]; if (typeof v === "string" && PLAIN_INT.test(v.trim())) r[c] = Number(v.trim()); });
      const dec = out.some((r) => typeof r[c] === "number" && !Number.isInteger(r[c] as number));
      return delta ? (dec ? "deltadec" : "delta") : dec ? "dec" : "int";
    }
    if (opts.wrap?.test(h)) return "wrap";
    return center ? "center" : "text";
  });
  return { rows: out as XCell[][], kinds };
}

const stampNow = () => new Date().toLocaleString("id-ID", { dateStyle: "long", timeStyle: "short" });

// ───────────── daftar per kategori ─────────────
const CAT_TAB: Record<ListCategory, string> = { ONLY_A: "C0392B", ONLY_B: "2E75B6", DUP: "7B5EA7", REVIEW: "D9822B" };

function categorySheet(list: CategoryList, ta: TableData, tb: TableData, names: FileNames, used: Set<string>, stamp: string): SheetSpec {
  const ex = localizeCategoryTable(buildCategoryExport(list, ta, tb), names);
  const lead = ex.header.indexOf("Keterangan") === 5 ? 6 : 5;
  // kolom data sumber yang kosong di semua baris tidak ikut ditampilkan (lebih rapi); kolom pengantar selalu tampil
  const keep = ex.header.map((_, c) => c < lead || ex.rows.some((r) => r[c] !== null && r[c] !== undefined && r[c] !== ""));
  const header = ex.header.filter((_, c) => keep[c]);
  const rows = ex.rows.map((r) => r.filter((_, c) => keep[c]));
  const fixed: Record<number, ColKind> = { 0: "center", 1: "textforced", 2: "wrap", 3: "center", 4: "wrap" };
  if (lead === 6) fixed[5] = "wrap";
  const { rows: prepared, kinds } = prepare(header, rows, { fixed });
  const title = listTitle(list.category, names);
  return {
    name: safeSheetName(title, used),
    title,
    subtitle: `${listHint(list.category, names)}  ·  ${list.items.length} baris  ·  ${list.receipts.length} nomor struk unik  ·  diekspor ${stamp}`,
    table: { header, rows: prepared, kinds },
    freezeCols: 2,
    tab: CAT_TAB[list.category],
  };
}

/** Satu daftar: sheet Ringkasan + sheet daftar (nama sheet = judul daftar dengan nama file asli). */
export function categoryWorkbook(list: CategoryList, ta: TableData, tb: TableData, names: FileNames, stamp = stampNow()): SheetSpec[] {
  const used = new Set<string>(["ringkasan"]);
  const title = listTitle(list.category, names);
  return [
    {
      name: "Ringkasan", title: "Ringkasan Daftar", subtitle: `${displayNames(names).a} vs ${displayNames(names).b}  ·  diekspor ${stamp}`, tab: "1F3A5F",
      kv: [["Daftar", title], ["File pertama", names.a], ["File kedua", names.b], ["Jumlah baris", list.items.length], ["Jumlah nomor struk unik", list.receipts.length]],
    },
    categorySheet(list, ta, tb, names, used, stamp),
  ];
}

/** Semua daftar dalam satu workbook: Ringkasan + satu sheet per kategori yang berisi. */
export function allListsWorkbook(lists: Record<ListCategory, CategoryList>, ta: TableData, tb: TableData, names: FileNames, stamp = stampNow()): SheetSpec[] {
  const used = new Set<string>(["ringkasan"]);
  const sheets: SheetSpec[] = [{
    name: "Ringkasan", title: "Ringkasan Semua Daftar", subtitle: `${displayNames(names).a} vs ${displayNames(names).b}  ·  diekspor ${stamp}`, tab: "1F3A5F",
    kv: [["File pertama", names.a], ["File kedua", names.b]],
    table: {
      header: ["Daftar", "Jumlah baris", "Nomor struk unik"],
      rows: LIST_CATEGORIES.map((c) => [listTitle(c, names), lists[c].items.length, lists[c].receipts.length]),
      kinds: ["text", "intc", "intc"],
    },
  }];
  LIST_CATEGORIES.forEach((c) => { if (lists[c].items.length) sheets.push(categorySheet(lists[c], ta, tb, names, used, stamp)); });
  return sheets;
}

// ───────────── seluruh hasil ─────────────
const STATUS_TONE: Record<string, Tone> = {
  "COCOK": "ok", "NOMINAL BERBEDA": "diff", "HANYA DI FILE A": "onlyA", "HANYA DI FILE B": "onlyB", "DUPLIKAT": "dup", "PERLU DITINJAU": "review",
};
const CENTER_COLS = /^(Tanggal|Baris|Jumlah|Selisih Nominal|Tax Berbeda|Sumber$|Status)/i;
const WRAP_COLS = /^(Catatan|Alasan|Keterangan|Kolom Berbeda|Nilai |Hasil Pasangan|Status Utama)/i;

function tableSheet(name: string, title: string, subtitle: string, origHeader: string[], header: string[], origRows: Cell[][], rows: Cell[][], tab: string, used: Set<string>, opts: { freezeCols?: number; toneCol?: string } = {}): SheetSpec {
  const tc = opts.toneCol ? origHeader.indexOf(opts.toneCol) : -1;
  // warna status dibaca dari data ASLI (sebelum nama file dimasukkan), supaya "HANYA DI FILE A" tetap dikenali
  const tones = tc >= 0 ? origRows.map((r) => (typeof r[tc] === "string" ? STATUS_TONE[(r[tc] as string).toUpperCase()] ?? null : null)) : undefined;
  const fixed: Record<number, ColKind> = {};
  origHeader.forEach((h, c) => { if (/^Nomor Struk/.test(h) || h === "Kunci Transaksi") fixed[c] = "textforced"; });
  if (tc >= 0) fixed[tc] = "center";
  const { rows: prepared, kinds } = prepare(origHeader, rows, { center: CENTER_COLS, wrap: WRAP_COLS, fixed });
  return { name: safeSheetName(name, used), title, subtitle, table: { header, rows: prepared, kinds, tones, toneCol: tc >= 0 ? tc : undefined }, freezeCols: opts.freezeCols, tab };
}

/** "Ekspor Hasil": Ringkasan + Hasil (status berwarna) + Selisih per Kolom + Detail Pemasangan + Perlu Ditinjau. */
export function resultWorkbook(data: ExportData, names: FileNames, stamp = stampNow()): SheetSpec[] {
  const loc = localizeExportData(data, names), d = displayNames(names);
  const used = new Set<string>();
  const sub = `${d.a} vs ${d.b}  ·  diekspor ${stamp}`;
  const sheets: SheetSpec[] = [{ name: safeSheetName("Ringkasan", used), title: "Ringkasan Perbandingan", subtitle: sub, tab: "1F3A5F", kv: loc.summary }];
  sheets.push(tableSheet("Hasil", "Hasil Perbandingan", `${data.rows.length} transaksi  ·  ${d.a} vs ${d.b}  ·  diekspor ${stamp}`, data.header, loc.header, data.rows, loc.rows, "2E8B57", used, { freezeCols: 2, toneCol: "Status" }));
  if (data.diffRows.length) sheets.push(tableSheet("Selisih per Kolom", "Selisih per Kolom", `${data.diffRows.length} selisih  ·  ${sub}`, data.diffHeader, loc.diffHeader, data.diffRows, loc.diffRows, "D9822B", used, { freezeCols: 1, toneCol: "Status" }));
  if (data.pairRows.length) sheets.push(tableSheet("Detail Pemasangan", "Detail Pemasangan", `${data.pairRows.length} pasangan  ·  ${sub}`, data.pairHeader, loc.pairHeader, data.pairRows, loc.pairRows, "7B5EA7", used, { freezeCols: 1, toneCol: "Status Utama" }));
  if (data.reviewRows.length) sheets.push(tableSheet("Perlu Ditinjau", "Perlu Ditinjau", `${data.reviewRows.length} baris  ·  ${sub}`, data.reviewHeader, loc.reviewHeader, data.reviewRows, loc.reviewRows, "C0392B", used, { freezeCols: 0 }));
  return sheets;
}
