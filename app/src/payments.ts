/** Payment lifecycle is separate from deterministic auction rules and seat identity.
 * All mutations happen inside the authoritative Room after authentication.
 */
import { allocatePrize, formatZec, parseZec, zip321, type Transfer } from "./zcash";
type Entry = { id:string; name:string };
export type PaymentGame = { phase:string; host:string; mode:string|null; entries:Entry[]; ids:string[]; names:string[]; money:number[]; votes:Record<string,number>; voteOrder:string[] };
type Member = { address:string; status:"ready"|"claimed"|"confirmed"|"rejected" };
type Award = {id:string; zatoshi:number};
type Settlement = { kind:"prize"|"refund"; pot:number; fee:number; awards:Award[]; transfers:Transfer[]; reported:boolean };
export type Pot = { ref:string; host:string; buyIn:number; members:Record<string,Member>; eligible:string[]|null; settlement: Settlement|null };
type Action = Record<string, unknown>;
type Outcome = { ok:true; pot:Pot } | { ok:false; error:string };
const no = (error:string):Outcome=>({ok:false,error});
const ok = (pot:Pot):Outcome=>({ok:true,pot});
const pending = (pot:Pot)=>Object.values(pot.members).some(m=>m.status==="claimed");

export function paymentAction(pot:Pot|undefined, s:PaymentGame, player:string, a:Action, address:string|null, reference:string):Outcome {
  const host=player===s.host;
  const registered=s.entries.some(e=>e.id===player);
  if(a.type==="pay_config") {
    if(!host || !registered || s.phase!=="lobby" || pot) return no("Only the registered host can enable a new pot in the lobby");
    const buyIn=parseZec(a.buyIn);
    if(!address || buyIn===null || a.network!=="testnet") return no("Testnet address and 0.00000001–1 test ZEC required");
    return ok({ref:reference,host:player,buyIn,members:{[player]:{address,status:"confirmed"}},eligible:null,settlement:null});
  }
  if(!pot || !registered) return no("No testnet pot for this player");
  if(a.ref!==pot.ref) return no("Payment session changed; refresh the room");
  const next=structuredClone(pot);
  if(a.type==="pay_report") {
    if(!host || !next.settlement || next.settlement.reported || !next.settlement.transfers.length) return no("No outstanding transfer for the host");
    if(a.confirm!==true) return no("Explicit manual wallet confirmation required");
    next.settlement.reported=true; return ok(next);
  }
  if(s.phase!=="lobby" || next.eligible!==null || next.settlement) return no("Payments are locked");
  const member=next.members[player];
  switch(a.type) {
    case "pay_address":
      if(host || !address || (member && member.status!=="ready")) return no("Address is invalid or locked");
      if(Object.entries(next.members).some(([id,m])=>id!==player && m.address===address)) return no("Use a distinct testnet receiving address");
      next.members[player]={address,status:"ready"}; return ok(next);
    case "pay_claim":
      if(host || !member || !["ready","rejected"].includes(member.status) || a.confirm!==true) return no("No new manual payment claim");
      member.status="claimed"; return ok(next);
    case "pay_confirm":
    case "pay_reject": {
      if(!host || typeof a.player!=="string" || !Object.hasOwn(next.members,a.player) || a.confirm!==true) return no("Only the host can review a pending claim");
      const target=next.members[a.player];
      if(!target || target.status!=="claimed") return no("Claim is no longer pending");
      target.status=a.type==="pay_confirm"?"confirmed":"rejected"; return ok(next);
    }
    case "pay_cancel": {
      if(!host || pending(next) || a.confirm!==true) return no("Host must first resolve pending claims");
      const awards=Object.entries(next.members).filter(([id,m])=>id!==next.host && m.status==="confirmed").map(([id])=>({id,zatoshi:next.buyIn}));
      next.settlement={kind:"refund",pot:awards.length*next.buyIn,fee:0,awards,transfers:transfers(next,awards,"Refund"),reported:awards.length===0};
      return ok(next);
    }
    default:return no("Unknown payment action");
  }
}
function transfers(p:Pot, awards:Award[], kind:string):Transfer[] {
  return awards.filter(a=>a.id!==p.host).map(a=>({address:p.members[a.id]!.address,zatoshi:a.zatoshi,memo:"Elka "+kind+" "+p.ref}));
}
export function paymentStartError(p:Pot|undefined, mode:unknown):string|null {
  if(!p) return null;
  if(p.settlement || p.eligible!==null) return "This payment session is closed; create a new room";
  if(mode!=="online") return "Testnet pot is online-only";
  if(pending(p)) return "Resolve all pending payment claims before starting";
  return null;
}
export function lockPot(p:Pot,s:PaymentGame):Pot {
  return {...p,eligible:s.ids.filter(id=>p.members[id]?.status==="confirmed")};
}
export function finishPot(p:Pot,s:PaymentGame):Pot {
  if(p.settlement || s.phase!=="done" || !p.eligible) return p;
  const rank=p.eligible.map(id=>{
    const i=s.ids.indexOf(id);
    return {id,votes:s.voteOrder.filter(v=>s.votes[v]===i).length,cash:s.money[i]!};
  });
  const {pot,fee,awards}=allocatePrize(rank,p.buyIn);
  const pays=transfers(p,awards,"Prize");
  return {...p,settlement:{kind:"prize",pot,fee,awards,transfers:pays,reported:pays.length===0}};
}
export function paymentView(p:Pot|undefined,s:PaymentGame,player:string) {
  if(!s.entries.some(e=>e.id===player) || s.mode==="local") return null;
  const host=player===s.host;
  if(!p) return s.phase==="lobby" && host ? {enabled:false} : null;
  const member=p.members[player];
  const collecting=s.phase==="lobby" && !p.settlement && p.eligible===null;
  const settlement=p.settlement;
  const eligible=p.eligible ?? Object.keys(p.members).filter(id=>p.members[id]?.status==="confirmed");
  const status=s.entries.map(e=>({id:e.id,name:e.name,status:p.members[e.id]?.status??"unregistered",
    reference:host && e.id!==p.host && p.members[e.id] ? "Elka buy-in "+p.ref+" "+e.id.slice(0,17) : null}));
  const memo="Elka buy-in "+p.ref+" "+player.slice(0,17);
  const request=collecting && !host && member && member.status==="ready" ? {
    address:p.members[p.host]!.address,amount:formatZec(p.buyIn),
    uri:zip321([{address:p.members[p.host]!.address,zatoshi:p.buyIn,memo}]),reference:memo
  } : null;
  return {enabled:true,network:"testnet",ref:p.ref,collecting,buyIn:formatZec(p.buyIn),
    pot:formatZec(eligible.length*p.buyIn),status,eligible:eligible.includes(player),
    ownAddress:member?.address??null,ownStatus:member?.status??"unregistered",
    request,canStart:!paymentStartError(p,"online"),
    settlement:settlement?{kind:settlement.kind,pot:formatZec(settlement.pot),fee:formatZec(settlement.fee),
      awards:settlement.awards.map(a=>({id:a.id,name:s.entries.find(e=>e.id===a.id)?.name??"Player",amount:formatZec(a.zatoshi)})),
      reported:settlement.reported,hasTransfers:settlement.transfers.length>0,
      // Only host gets other players' payout addresses, never spectators.
      uri:host && !settlement.reported?zip321(settlement.transfers):null,
      transfers:host && !settlement.reported?settlement.transfers.map(t=>({address:t.address,amount:formatZec(t.zatoshi),uri:zip321([t])})):[],
    }:null};
}
