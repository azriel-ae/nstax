import { describe, expect, it } from "vitest";
import { parsePointCoffeeCsv } from "../parsers/pointcoffeParser";
import { parsePointCoffeeMonthly } from "../parsers/pointcoffeMonthly";

const HEADER = "TANGGAL|WAKTU|TOKO|NO_STRUK|SHIFT|STATION|DESKRIPSI_ITEM|DPP|PAJAK_RESTORAN";
const csv = (lines: string[], name: string, lastModified = 1) => new File([[HEADER, ...lines].join("\n")], name, { lastModified });

describe("parsePointCoffeeMonthly", () => {
  it("merges all CSV files, keeps the mapping, and makes rn globally unique", async () => {
    const f1 = csv(["2026-09-01|08:00:00|TCYN|1|1|A|Latte|10000|1000", "2026-09-01|09:00:00|TCYN|2|1|A|Tea|20000|2000"], "pc_01.csv");
    const f2 = csv(["2026-09-02|08:00:00|TCYN|1|1|A|Latte|30000|3000", "bad|row"], "pc_02.csv");
    const f3 = csv(["2026-09-03|08:00:00|TCYN|1|1|A|Latte|40000|4000"], "pc_03.csv");
    const res = await parsePointCoffeeMonthly([f3, f1, f2]);
    expect(res.ok).toBe(true);
    expect(res.allMonthlyRows.length).toBe(4);
    expect(res.monthlySummary).toMatchObject({ transactionCount: 4, subtotal: 100000, dpp: 100000, tax: 10000, total: 110000, totalFiles: 3, warningFiles: 1 });
    expect(res.validation.ok).toBe(true);
    expect(new Set(res.allMonthlyRows.map((r) => r.no_struk)).size).toBe(4);
    expect(res.allMonthlyRows[0]).toMatchObject({ no_struk: "TCYN_12026-09-0108:00:00_1", date_trans: "2026-09-01 08:00:00", keterangan: "CSV file" });
  });

  it("single-file behaviour keeps the local rn", () => {
    const r = parsePointCoffeeCsv([HEADER, "2026-09-02|08:00:00|TCYN|1|1|A|Latte|30000|3000"].join("\n"));
    expect(r.rows[0].no_struk).toBe("TCYN_12026-09-0208:00:00_1");
  });

  it("reports a file with a wrong delimiter as an error, other files still count", async () => {
    const bad = new File(["TANGGAL,WAKTU,TOKO"], "bad.csv");
    const res = await parsePointCoffeeMonthly([csv(["2026-09-01|08:00:00|TCYN|1|1|A|Latte|10000|1000"], "ok.csv"), bad]);
    expect(res.monthlySummary).toMatchObject({ successFiles: 1, failedFiles: 1, transactionCount: 1 });
  });
});
