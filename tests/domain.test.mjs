import { test } from "node:test";
import assert from "node:assert/strict";
import { adherence, daysLeft, doses } from "../src/lib/domain.ts";

const med = { id: "1", per_dose: 2, stock: 30, times: ["00:00", "23:59"], timezone: "UTC", created_at: "2000-01-01T00:00:00Z", deleted_at: null };

test("days left follows the schedule", () => assert.equal(daysLeft(med), 7));
test("a confirmed dose is Taken, an old unconfirmed one is Unconfirmed", () => {
  const day = doses([med], [], 1, 30)[0].day;
  const list = doses([med], [{ medication_id: "1", day, time: "00:00", status: "taken" }], 1, 30);
  assert.deepEqual(list.map((d) => d.status), ["Taken", "Unconfirmed"]);
});
test("family status", () => {
  assert.equal(adherence(0, []), "No medication configured");
  assert.equal(adherence(1, [{ status: "Taken" }]), "Following schedule");
  assert.equal(adherence(1, [{ status: "Unconfirmed" }]), "Needs attention");
});
