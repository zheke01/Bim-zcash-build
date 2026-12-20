import { describe, expect, it } from "vitest";
import { allocatePrize, formatZec, parseZec, testnetAddress, zip321 } from "../src/zcash";
import { paymentAction, paymentStartError, paymentView, lockPot, finishPot, type Pot, type PaymentGame } from "../src/payments";

// Synthetic transparent payloads and checksums, not actual wallet accounts.
export const A="tm9ofD7kHR7AF8MsJomEzLqGcrLCBkD9gDj";
export const B="tm9ty64b2UE2PWqVH1NN7hBmZr27U771NKY";
const C="t26e7rVrTSoaVcyx3BsbtTR9SWMdFai6pgZ";
const main="t1HxutHFt2Sejz7fs92wFVAbsFM7NDjsBG6";
const s:PaymentGame={phase:"lobby",host:"h",mode:null,entries:[{id:"h",name:"H"},{id:"b",name:"B"},{id:"c",name:"C"}],ids:[],names:[],money:[],votes:{},voteOrder:[]};
const ref="test-ref";
function mutate(p:Pot|undefined, player:string, a:Record<string,unknown>, address:string|null=null, game=s):Pot {
  const r=paymentAction(p,game,player,{ref,...a},address,ref);
  if(!r.ok) throw new Error(r.error);
  return r.pot;
}
const config=()=>mutate(undefined,"h",{type:"pay_config",network:"testnet",buyIn:"0.01"},A);
const claim=(p:Pot,id:string,address:string)=>mutate(mutate(p,id,{type:"pay_address"},address),id,{type:"pay_claim",confirm:true});
const confirm=(p:Pot,id:string)=>mutate(p,"h",{type:"pay_confirm",player:id,confirm:true});

describe("testnet math and encoding",()=>{
  it("uses exactly eight decimal digits without floating amount parsing",()=>{
    expect(parseZec("0.00000001")).toBe(1);
    expect(parseZec("0.12345678")).toBe(12345678);
    expect(parseZec("1.00000000")).toBe(100000000);
    for(const v of [0,1,null,"0","-0.01","1.00000001","1e-5"," 0.01","0.000000001","00.1","NaN","1."]) expect(parseZec(v),String(v)).toBeNull();
    expect(formatZec(1)).toBe("0.00000001");
    expect(formatZec(300000001)).toBe("3.00000001");
    expect(formatZec(0)).toBe("0");
  });
  it("verifies transparent checksum and version bytes",async()=>{
    for(const a of [A,B,C]) expect(await testnetAddress(a)).toBe(a);
    for(const a of [main,A.slice(0,-1)+"Z","u1qqqqqqqq","zs1qqqqqqqq",A+"?amount=1","utest1"+"q".repeat(200),null]) expect(await testnetAddress(a)).toBeNull();
  });
  it("validates shielded HRP, checksum, casing and padding",async()=>{
    // Independent encoder for artificial receiver bytes; wallet validity is not claimed.
    const encode=(hrp:string,bytes:number,constant:number)=>{
      const alphabet="qpzry9x8gf2tvdw0s3jn54khce6mua7l";
      const data=Array.from({length:Math.ceil(bytes*8/5)},()=>0);
      const chars=[...hrp].map(c=>c.charCodeAt(0));
      let chk=1;
      for(const d of [...chars.map(c=>c>>5),0,...chars.map(c=>c&31),...data,0,0,0,0,0,0]){
        const top=chk>>25;chk=((chk&0x1ffffff)<<5)^d;
        [0x3b6a57b2,0x26508e6d,0x1ea119fa,0x3d4233dd,0x2a1462b3].forEach((g,i)=>{if((top>>i)&1) chk^=g;});
      }
      chk^=constant;
      return hrp+"1"+[...data,...Array.from({length:6},(_,i)=>(chk>>(5*(5-i)))&31)].map(n=>alphabet[n]).join("");
    };
    const sap=encode("ztestsapling",43,1), ua=encode("utest",61,0x2bc830a3);
    expect(await testnetAddress(sap)).toBe(sap);
    expect(await testnetAddress(ua.toUpperCase())).toBe(ua);
    expect(await testnetAddress(ua.slice(0,2).toUpperCase()+ua.slice(2))).toBeNull();
    expect(await testnetAddress(encode("u",61,0x2bc830a3))).toBeNull();
    expect(await testnetAddress(encode("utest",61,1))).toBeNull();
    expect(zip321([{address:sap,zatoshi:1,memo:"Elka 123"}])).toBe("zcash:"+sap+"?amount=0.00000001&memo=RWxrYSAxMjM");
  });
  it("constructs single and indexed multi-payment ZIP-321 requests without transparent memos",()=>{
    expect(zip321([{address:A,zatoshi:1,memo:"reference"}])).toBe("zcash:"+A+"?amount=0.00000001");
    expect(zip321([{address:A,zatoshi:100},{address:B,zatoshi:200}])).toBe("zcash:?address="+A+"&amount=0.000001&address.1="+B+"&amount.1=0.000002");
    expect(zip321([])).toBeNull();
    expect(()=>zip321([{address:main,zatoshi:1}])).toThrow();
    expect(()=>zip321([{address:A,zatoshi:0}])).toThrow();
  });
  it("allocates fee and prize conservatively for 1–6 eligible players, all tie variants",()=>{
    for(let n=1;n<=6;n++) for(const buy of [1,3,99,10001,100000000]) for(const tie of [true,false]) {
      const rank=Array.from({length:n},(_,i)=>({id:String(i),votes:tie?0:i,cash:5}));
      const p=allocatePrize(rank,buy);
      expect(p.fee).toBe(Math.floor(n*buy/20));
      expect(p.awards.reduce((a,b)=>a+b.zatoshi,0)+p.fee).toBe(n*buy);
      expect(p.awards.every(a=>Number.isSafeInteger(a.zatoshi)&&a.zatoshi>0)).toBe(true);
      expect(p).toEqual(allocatePrize([...rank].reverse(),buy));
    }
  });
  it("ranks fewest worst votes then most cash, and splits full ties",()=>{
    const p=allocatePrize([{id:"a",votes:1,cash:20},{id:"b",votes:0,cash:1},{id:"c",votes:0,cash:10}],10000);
    expect(p).toEqual({pot:30000,fee:1500,pool:28500,awards:[{id:"c",zatoshi:19950},{id:"b",zatoshi:8550}]});
    expect(allocatePrize([{id:"a",votes:0,cash:5},{id:"b",votes:0,cash:5},{id:"c",votes:0,cash:5}],10000).awards.map(x=>x.zatoshi)).toEqual([9500,9500,9500]);
  });
});
describe("authoritative pot lifecycle",()=>{
  it("requires host, registered seat, testnet and string amount",()=>{
    for(const [player,network,buy] of [["b","testnet","0.01"],["h","mainnet","0.01"],["h","testnet",0.01]]) {
      expect(paymentAction(undefined,s,String(player),{type:"pay_config",network,buyIn:buy},A,ref).ok).toBe(false);
    }
    expect(config().members.h?.status).toBe("confirmed");
    expect(paymentAction(config(),s,"h",{type:"pay_config",network:"testnet",buyIn:"0.02"},B,ref).ok).toBe(false);
  });
  it("privately presents deposit request and prevents address duplicates, forged claims, or stale refs",()=>{
    const p=config();
    expect(paymentView(p,s,"spectator")).toBeNull();
    expect(paymentAction(p,s,"b",{type:"pay_address",ref},A,ref).ok).toBe(false);
    expect(paymentAction(p,s,"b",{type:"pay_claim",ref,confirm:true},null,ref).ok).toBe(false);
    const q=mutate(p,"b",{type:"pay_address"},B);
    expect(paymentView(q,s,"b")).toMatchObject({ownAddress:B,request:{address:A,uri:"zcash:"+A+"?amount=0.01"}});
    expect(JSON.stringify(paymentView(q,s,"c"))).not.toContain(B);
    expect(paymentAction(q,s,"b",{type:"pay_claim",ref:"old",confirm:true},null,ref).ok).toBe(false);
    expect(paymentAction(q,s,"b",{type:"pay_confirm",ref,player:"b",confirm:true},null,ref).ok).toBe(false);
    expect(p.members.b).toBeUndefined();
  });
  it("freezes confirmed membership, rejects unprocessed claims and blocks local mode",()=>{
    const p=claim(config(),"b",B);
    expect(paymentStartError(p,"online")).not.toBeNull();
    expect(paymentAction(p,s,"b",{type:"pay_address",ref},C,ref).ok).toBe(false);
    expect(paymentAction(p,s,"h",{type:"pay_cancel",ref,confirm:true},null,ref).ok).toBe(false);
    const confirmed=confirm(p,"b");
    expect(paymentStartError(confirmed,"local")).not.toBeNull();
    expect(paymentStartError(confirmed,"online")).toBeNull();
    const started={...s,phase:"auction",mode:"online",ids:["h","b","c"]};
    const locked=lockPot(confirmed,started);
    expect(locked.eligible).toEqual(["h","b"]);
    expect(paymentAction(locked,started,"c",{type:"pay_address",ref},C,ref).ok).toBe(false);
    expect(paymentView(locked,started,"b")).toMatchObject({eligible:true,request:null});
    expect(paymentView(locked,started,"c")).toMatchObject({eligible:false});
  });
  it("settles from actual votes, excludes unpaid and host self-transfer, and requires manual report",()=>{
    const p=confirm(claim(config(),"b",B),"b");
    const started={...s,mode:"online",phase:"auction",ids:["h","b","c"]};
    const done={...started,phase:"done",money:[0,10,20],votes:{h:2,b:0,c:0},voteOrder:["h","b","c"]};
    const settled=finishPot(lockPot(p,started),done);
    expect(settled.settlement).toMatchObject({kind:"prize",pot:2000000,fee:100000,awards:[{id:"b",zatoshi:1900000}],reported:false});
    expect(paymentView(settled,done,"h")).toMatchObject({settlement:{uri:"zcash:"+B+"?amount=0.019"}});
    expect(paymentView(settled,done,"b")).toMatchObject({settlement:{uri:null,transfers:[]}});
    expect(paymentAction(settled,done,"b",{type:"pay_report",ref,confirm:true},null,ref).ok).toBe(false);
    expect(finishPot(settled,done)).toBe(settled);
    const reported=mutate(settled,"h",{type:"pay_report",confirm:true},null,done);
    expect(paymentView(reported,done,"h")).toMatchObject({settlement:{reported:true,uri:null}});
    const hostWin=finishPot(lockPot(p,started),{...done,votes:{h:1,b:2,c:1}});
    expect(hostWin.settlement?.transfers).toEqual([]);
  });
  it("cancels irreversibly with exact refunds only for confirmed guests, no fee or host transfer",()=>{
    const p=confirm(claim(config(),"b",B),"b");
    const cancelled=mutate(p,"h",{type:"pay_cancel",confirm:true});
    expect(cancelled.settlement).toMatchObject({kind:"refund",fee:0,pot:1000000,awards:[{id:"b",zatoshi:1000000}],reported:false});
    expect(paymentStartError(cancelled,"online")).not.toBeNull();
    expect(paymentAction(cancelled,s,"c",{type:"pay_address",ref},C,ref).ok).toBe(false);
    expect(mutate(cancelled,"h",{type:"pay_report",confirm:true}).settlement?.reported).toBe(true);
  });
});
