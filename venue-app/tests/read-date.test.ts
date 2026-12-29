import { describe, expect, it } from "vitest";
import { formatBS } from "@/shared/dates";
import { readDates } from "@/shared/read-date";

// 13 Poush 2083
const today = "2026-12-28";
const read = (text: string) => readDates(text, today).map((f) => (f.day ? formatBS(f.day).replace(/\s/g, " ") : f.month.join("/")));

describe("dates as people type them in the search bar", () => {
  it("knows today and its neighbours", () => {
    expect(read("today")).toEqual(["13 Poush 2083"]);
    expect(read("Tomorrow")).toEqual(["14 Poush 2083"]);
    expect(read("yesterday")).toEqual(["12 Poush 2083"]);
  });
  it("reads a Nepali day and month in either order, whatever the spelling", () => {
    for (const t of ["15 magh", "magh 15", "15 Magh 2083", "2083 magh 15", "15-magh-2083"]) expect(read(t), t).toEqual(["15 Magh 2083"]);
    expect(read("3 phalgun")).toEqual(["3 Falgun 2083"]);
    expect(read("3 fagun")).toEqual(["3 Falgun 2083"]);
  });
  it("without a year takes the nearest one, before or after today", () => {
    expect(read("20 mangsir")).toEqual(["20 Mangsir 2083"]);
    expect(read("5 baisakh")).toEqual(["5 Baisakh 2084"]);
  });
  it("opens a whole month", () => {
    expect(read("magh")).toEqual(["2083/10"]);
    expect(read("magh 2084")).toEqual(["2084/10"]);
  });
  it("reads English dates and tells the two calendars apart by the year", () => {
    expect(read("29 jan 2027")).toEqual(["15 Magh 2083"]);
    expect(read("2027-01-29")).toEqual(["15 Magh 2083"]);
    expect(read("2083-10-15")).toEqual(["15 Magh 2083"]);
    expect(read("2083/10/15")).toEqual(["15 Magh 2083"]);
  });
  it("offers both when the letters fit both calendars", () => {
    // "mar" is Marga (Mangsir) and March
    expect(read("mar 10")).toHaveLength(2);
  });
  it("does not see a date in names, phone numbers, amounts or days that do not exist", () => {
    for (const t of ["sita shrestha", "9841000001", "15", "2083", "40 magh", "31 feb 2027", "2083-13-01", "15 magh sharma", "", "bk-2083-0001"]) expect(read(t), t).toEqual([]);
  });
});
