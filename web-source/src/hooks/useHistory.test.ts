import { describe, expect, it } from "vitest";
import { historyReducer, type HistoryState } from "./useHistory";

describe("layout history", () => {
  it("undoes and redoes coordinates, pins, canvas and algorithm atomically without mutating the input", () => {
    const a = { positions: { a: { x: 10, y: 20 } }, options: { algorithm: "force" }, pins: ["a"], canvas: { width: 1000, height: 680 } };
    const b = { positions: { a: { x: 50, y: 60 } }, options: { algorithm: "stress" }, pins: [], canvas: { width: 800, height: 900 } };
    const initial: HistoryState<typeof a> = { present: a, past: [], future: [] };
    const committed = historyReducer(initial, { type: "commit", value: b });
    expect(historyReducer(initial, { type: "commit", value: b })).toEqual(committed);
    expect(initial.past).toEqual([]);
    const undone = historyReducer(committed, { type: "undo" });
    expect(undone.present).toEqual(a);
    expect(historyReducer(undone, { type: "redo" }).present).toEqual(b);
  });
  it("records a drag as one operation even after transient pointer updates", () => {
    const initial = { present: 1, past: [], future: [] };
    const transient = historyReducer(initial, { type: "transient", value: 2 });
    const dragged = historyReducer(transient, { type: "from", previous: 1, value: 3 });
    expect(historyReducer(dragged, { type: "undo" }).present).toBe(1);
  });
});
