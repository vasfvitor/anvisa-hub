import { afterEach, describe, expect, it } from "vitest";
import { fmtDate, fmtDateTime, fmtInt, fmtTime } from "../src/lib/format";

describe("format", () => {
  it("integers in pt-BR", () => {
    expect(fmtInt(9364)).toBe("9.364");
    expect(fmtInt(0)).toBe("0");
  });
  it("a plain date stays the calendar day", () => {
    expect(fmtDate("2026-10-08")).toBe("08/10/2026");
  });
  it("a timestamp is shown in Brasília", () => {
    // 23:13 UTC is 20:13 in Brasília, same day
    expect(fmtDate("2026-10-06T23:13:12Z")).toBe("06/10/2026");
    // 02:00 UTC is still the previous day in Brasília
    expect(fmtDate("2026-10-07T02:00:00Z")).toBe("06/10/2026");
    expect(fmtDateTime("2026-10-08T13:11:43.363037-03:00")).toBe("08/10/2026, 13:11");
  });

  describe("on a build machine in another zone", () => {
    const tz = process.env.TZ;
    afterEach(() => {
      if (tz === undefined) delete process.env.TZ;
      else process.env.TZ = tz;
    });

    it.each(["UTC", "Asia/Tokyo", "America/Sao_Paulo"])("reads a timestamp without offset as written (%s)", (zona) => {
      process.env.TZ = zona;
      expect(fmtDate("2026-12-08T00:00:00")).toBe("08/12/2026");
      expect(fmtDate("2026-12-08T23:59:59.5")).toBe("08/12/2026");
      expect(fmtDateTime("2026-12-08T01:23:23")).toBe("08/12/2026, 01:23");
      expect(fmtTime("2026-12-08T01:23:23")).toBe("01:23");
      // with an offset it is a moment, shown in Brasília
      expect(fmtDate("2026-12-08T01:00:00Z")).toBe("07/12/2026");
      expect(fmtDateTime("2026-12-08T01:00:00+00:00")).toBe("07/12/2026, 22:00");
      expect(fmtDate("Tue, 08 Dec 2026 16:41:31 GMT")).toBe("08/12/2026");
    });

    it("is a zone the test really switches to (the old reading gave the day before on UTC)", () => {
      process.env.TZ = "UTC";
      expect(new Date("2026-12-08T00:00:00").toISOString()).toBe("2026-12-08T00:00:00.000Z");
    });
  });
});
