import { describe, expect, it } from "vitest";
import { cueFor } from "../public/audio.js";

const base = { phase: "auction", lot: { index: 1, bid: 0, res: null, out: [], reveal: null }, votes: { count: 0 } };
describe("audio state transitions", () => {
  it("ignores initial and duplicate snapshots", () => {
    expect(cueFor(null,base)).toBeNull();
    expect(cueFor(base,structuredClone(base))).toBeNull();
  });
  it("plays only accepted bid, pass, lot and vote transitions", () => {
    expect(cueFor(base,{...base,lot:{...base.lot,bid:1}})).toBe("bid");
    expect(cueFor(base,{...base,lot:{...base.lot,out:[0]}})).toBe("pass");
    expect(cueFor(base,{...base,lot:{...base.lot,index:2}})).toBe("next");
    const voting = {...base,phase:"voting"};
    expect(cueFor(voting,{...voting,votes:{count:1}})).toBe("vote");
    expect(cueFor(voting,{...voting,phase:"done"})).toBe("fanfare");
  });
  it("never infers private mystery contents", () => {
    expect(cueFor(base,{...base,lot:{...base.lot,res:0,reveal:null}})).toBe("win");
    expect(cueFor(base,{...base,lot:{...base.lot,res:0,reveal:"пустая коробка"}})).toBe("bad");
  });
});
