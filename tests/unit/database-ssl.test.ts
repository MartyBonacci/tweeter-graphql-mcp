import { describe, expect, it } from "vitest";

import { databaseSslSetting } from "~/utils/db.server";

describe("database SSL setting", () => {
  it('the database client keeps SSL on unless DATABASE_SSL is exactly "disable"', () => {
    expect(databaseSslSetting({})).toBe("require");
    expect(databaseSslSetting({ DATABASE_SSL: "disable" })).toBe(false);

    for (const notQuiteDisable of ["false", "off", "no", "", "Disable", "disabled", " disable"]) {
      expect(databaseSslSetting({ DATABASE_SSL: notQuiteDisable })).toBe("require");
    }
  });

  it("the app refuses to start with SSL off in production", () => {
    expect(() =>
      databaseSslSetting({ DATABASE_SSL: "disable", NODE_ENV: "production" }),
    ).toThrow(/DATABASE_SSL=disable is not allowed when NODE_ENV=production/);

    expect(databaseSslSetting({ NODE_ENV: "production" })).toBe("require");
    expect(databaseSslSetting({ DATABASE_SSL: "disable", NODE_ENV: "test" })).toBe(false);
  });
});
