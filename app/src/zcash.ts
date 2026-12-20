/** Testnet-only payment requests. No wallet, keys, RPC, chain reads or transfers.
 * ZIP-321 / ZIP-316 / Zcash protocol §5.6. Transport-level address validation;
 * the user's testnet wallet must validate receiver semantics and ownership.
 */
const ZAT = 100_000_000;
const MAX_BUY_IN = ZAT; // at most one test ZEC per participant
const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const B32 = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";
const GEN = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];

export function parseZec(value: unknown): number | null {
  if (typeof value !== "string" || !/^(0|1)(?:\.[0-9]{1,8})?$/.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  const amount = Number(whole) * ZAT + Number(fraction.padEnd(8, "0"));
  return amount > 0 && amount <= MAX_BUY_IN ? amount : null;
}
export function formatZec(amount: number): string {
  if (!Number.isSafeInteger(amount) || amount < 0) throw new Error("invalid zatoshi amount");
  const whole = Math.floor(amount / ZAT);
  const frac = String(amount % ZAT).padStart(8, "0").replace(/0+$/, "");
  return frac ? whole + "." + frac : String(whole);
}

function bech32(value: string, hrp: string, checksum: number, sapling: boolean): boolean {
  const words = [...value.slice(hrp.length + 1)].map(c => B32.indexOf(c));
  if (words.some(n => n < 0)) return false;
  // Sapling is 43 raw bytes. Unified has at least one shielded receiver and
  // padding; check only encoding here, not the F4Jumble receiver payload.
  const payload = words.slice(0, -6);
  if (sapling ? payload.length !== 69 : payload.length < 98) return false;
  const padding = payload.length * 5 % 8;
  if (padding >= 5 || ((payload.at(-1) ?? 0) & ((1 << padding) - 1))) return false;
  let chk = 1;
  const chars = [...hrp].map(c => c.charCodeAt(0));
  for (const n of [...chars.map(c=>c>>5), 0, ...chars.map(c=>c&31), ...words]) {
    const top = chk >>> 25;
    chk = ((chk & 0x1ffffff) << 5) ^ n;
    for (let i = 0; i < 5; i++) if ((top >>> i) & 1) chk ^= GEN[i]!;
  }
  return chk === checksum;
}
export async function testnetAddress(input: unknown): Promise<string | null> {
  if (typeof input !== "string" || input.length > 400 || !/^[a-zA-Z0-9]+$/.test(input)) return null;
  // Only allow specific testnet encodings, never infer network from a flag.
  const a = input.toLowerCase();
  if (a.startsWith("utest1") || a.startsWith("ztestsapling1")) {
    if (input !== a && input !== input.toUpperCase()) return null;
    const sapling = a.startsWith("ztestsapling1");
    return bech32(a, sapling ? "ztestsapling" : "utest", sapling ? 1 : 0x2bc830a3, sapling) ? a : null;
  }
  if (!/^(?:tm|t2)[1-9A-HJ-NP-Za-km-z]{33}$/.test(input)) return null;
  let n = 0n;
  for (const c of input) n = n * 58n + BigInt(B58.indexOf(c));
  let hex = n.toString(16);
  if (hex.length % 2) hex = "0" + hex;
  if (hex.length !== 52 || !["1d25", "1cba"].includes(hex.slice(0,4))) return null;
  const raw = Uint8Array.from(hex.match(/../g)!, x => parseInt(x, 16));
  const first = await crypto.subtle.digest("SHA-256", raw.slice(0, 22));
  const second = new Uint8Array(await crypto.subtle.digest("SHA-256", first));
  return raw.slice(22).every((b,i) => b === second[i]) ? input : null;
}

export type Transfer = { address: string; zatoshi: number; memo?: string };
export function zip321(transfers: Transfer[]): string | null {
  if (!transfers.length) return null;
  if (transfers.some(p => !/^(?:utest1|ztestsapling1|tm|t2)[a-zA-Z0-9]+$/.test(p.address) ||
      p.address.length > 400 || !Number.isSafeInteger(p.zatoshi) || p.zatoshi <= 0 ||
      (p.memo !== undefined && (!/^[ -~]*$/.test(p.memo) || p.memo.length > 512)))) {
    throw new Error("invalid testnet transfer");
  }
  const query = transfers.flatMap((p,i) => {
    const suffix = i ? "." + i : "";
    const items = transfers.length === 1 ? [] : ["address" + suffix + "=" + p.address];
    items.push("amount" + suffix + "=" + formatZec(p.zatoshi));
    if (p.memo && (p.address.startsWith("utest1") || p.address.startsWith("ztestsapling1"))) {
      const encoded = btoa(p.memo).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
      items.push("memo" + suffix + "=" + encoded);
    }
    return items;
  });
  return "zcash:" + (transfers.length === 1 ? transfers[0]!.address : "") + "?" + query.join("&");
}

/** Immutable integer allocation. Best tree = FEWEST worst-tree votes, then
 * MOST cash. Identical ranks share the sum of their occupied prize positions,
 * including a three-way tie; at most one zatoshi remainder per tied player.
 * The host's share stays at the host; it is never a self-transfer.
 */
export type Rank = { id: string; votes: number; cash: number };
export function allocatePrize(eligible: Rank[], buyIn: number) {
  const pot = eligible.length * buyIn;
  // BigInt division truncates exactly, without fractional Number intermediates.
  // Convert only bounded zatoshi totals back to JSON-safe Number integers.
  const fee = Number(BigInt(pot) / 20n);
  const pool = pot - fee;
  const first = eligible.length >= 3 ? Number(BigInt(pool) * 7n / 10n) : pool;
  const prizes = [first, pool - first];
  const ranked = [...eligible].sort((a,b)=>a.votes-b.votes || b.cash-a.cash || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const awards: {id:string; zatoshi:number}[] = [];
  for (let i=0;i<ranked.length;) {
    let end = i+1;
    while(end<ranked.length && ranked[end]!.votes===ranked[i]!.votes && ranked[end]!.cash===ranked[i]!.cash) end++;
    const amount = prizes.slice(i,end).reduce((a,b)=>a+b,0);
    const each = Number(BigInt(amount)/BigInt(end-i));
    const remainder = amount%(end-i);
    for(let k=i;k<end;k++) {
      const zatoshi = each + (k-i<remainder ? 1 : 0);
      if(zatoshi>0) awards.push({id:ranked[k]!.id,zatoshi});
    }
    i=end;
  }
  return {pot,fee,pool,awards};
}
