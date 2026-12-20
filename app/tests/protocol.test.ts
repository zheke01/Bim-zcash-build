import { describe, expect, it } from "vitest";
import { parseClientMessage } from "../src/protocol";

const size = (s:string) => new TextEncoder().encode(s).length;
describe("wire boundary regression",()=>{
  it.each(["", "{", "null", "[]", "42", '"join"'])("rejects malformed/non-object frame %s", raw=>{
    expect(parseClientMessage(raw).ok).toBe(false);
  });
  it("rejects binary data and unsupported message types",()=>{
    expect(parseClientMessage(new Uint8Array([123,125]).buffer)).toEqual({ok:false,error:"expected a text frame"});
    expect(parseClientMessage('{"type":"pay_confirm"}')).toEqual({ok:false,error:"unknown message type"});
    expect(parseClientMessage('{"type":"action"}')).toEqual({ok:false,error:"action required"});
  });
  it("accepts exactly the frame size boundary in UTF-8 bytes",()=>{
    const frame=JSON.stringify({type:"reset",padding:""});
    const exact=JSON.stringify({type:"reset",padding:"x".repeat(16384-size(frame))});
    expect(size(exact)).toBe(16384);
    expect(parseClientMessage(exact)).toEqual({ok:true,msg:{type:"reset"}});
    const over=JSON.stringify({type:"reset",padding:"x".repeat(16384-size(frame)+1)});
    expect(parseClientMessage(over)).toEqual({ok:false,error:"message too large"});
    const multi=JSON.stringify({type:"reset",padding:"🎄".repeat(4096)});
    expect(multi.length).toBeLessThan(16384);
    expect(parseClientMessage(multi)).toEqual({ok:false,error:"message too large"});
  });
  it("bounds the action payload separately from the frame",()=>{
    const at="a".repeat(4094), over=at+"a";
    expect(parseClientMessage(JSON.stringify({type:"action",action:at})).ok).toBe(true);
    expect(parseClientMessage(JSON.stringify({type:"action",action:over}))).toEqual({ok:false,error:"action too large"});
    expect(parseClientMessage(JSON.stringify({type:"action",action:"🎄".repeat(1024)}))).toEqual({ok:false,error:"action too large"});
  });
  it("ignores forged envelope metadata and rejects public identifiers as credentials",()=>{
    const token="ab".repeat(32);
    expect(parseClientMessage(JSON.stringify({type:"join",token,playerId:"host",isHost:true}))).toEqual({ok:true,msg:{type:"join",token}});
    for(const bad of [null,[],123,"a".repeat(63),"a".repeat(65),"g".repeat(64),"p"+token,token.toUpperCase()]){
      expect(parseClientMessage(JSON.stringify({type:"join",token:bad}))).toEqual({ok:false,error:"invalid join credential"});
    }
    expect(parseClientMessage(JSON.stringify({type:"action",playerId:"host",action:{type:"pay_confirm",ref:"stale"}}))).toEqual({ok:true,msg:{type:"action",action:{type:"pay_confirm",ref:"stale"}}});
  });
});
