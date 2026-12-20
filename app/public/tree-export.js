// Export only the already-visible tree artwork, never the room/page, player
// names, seat credentials, votes or payment data. Inline local artwork before
// rasterizing so the PNG is portable and the canvas stays origin-clean.
function readData(blob) {
  return new Promise((resolve,reject) => {
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result);
    reader.onerror=reject;
    reader.readAsDataURL(blob);
  });
}
function loadImage(src) {
  return new Promise((resolve,reject) => {
    const img=new Image();
    img.onload=()=>resolve(img);
    img.onerror=()=>reject(new Error("Image could not be decoded"));
    img.src=src;
  });
}
export async function treePng(svg) {
  if (!svg || svg.localName !== "svg") throw new Error("No visible tree");
  const copy=svg.cloneNode(true);
  copy.setAttribute("width","1000");
  copy.setAttribute("height","1200");
  copy.removeAttribute("class");
  copy.querySelectorAll("[class]").forEach(el=>el.removeAttribute("class"));
  const cache=new Map();
  await Promise.all([...copy.querySelectorAll("image")].map(async el=>{
    const url=new URL(el.getAttribute("href"), location.origin);
    if (url.origin!==location.origin || !/^\/art\/[a-z0-9]+\.webp$/.test(url.pathname)) throw new Error("Unexpected artwork URL");
    if (!cache.has(url.href)) cache.set(url.href,fetch(url.href).then(r=>{
      if (!r.ok) throw new Error("Artwork unavailable");
      return r.blob();
    }).then(readData));
    el.setAttribute("href",await cache.get(url.href));
  }));
  const resource=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(copy)],{type:"image/svg+xml;charset=utf-8"}));
  try {
    const img=await loadImage(resource);
    const canvas=document.createElement("canvas");
    canvas.width=1200; canvas.height=1500;
    const ctx=canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas unavailable");
    const bg=ctx.createLinearGradient(0,0,1200,1500);
    bg.addColorStop(0,"#1c5941"); bg.addColorStop(1,"#08251b");
    ctx.fillStyle=bg; ctx.fillRect(0,0,1200,1500);
    ctx.strokeStyle="#f6c445";ctx.lineWidth=4;ctx.strokeRect(30,30,1140,1440);
    ctx.fillStyle="#fff8ef";ctx.textAlign="center";ctx.font="bold 52px system-ui, sans-serif";
    ctx.fillText("BUILD-A-TREE",600,100);
    ctx.drawImage(img,100,135,1000,1200);
    ctx.font="26px system-ui, sans-serif";ctx.fillStyle="#ddd6bd";
    ctx.fillText("elka-auction.higgsfield.app",600,1410);
    return await new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error("PNG export failed")),"image/png"));
  } finally { URL.revokeObjectURL(resource); }
}
function download(file) {
  const url=URL.createObjectURL(file);
  const a=document.createElement("a");
  a.href=url;a.download=file.name;document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}
export async function exportTree(svg, share) {
  const blob=await treePng(svg);
  const file=new File([blob],"build-a-tree.png",{type:"image/png"});
  if (share && typeof navigator.share==="function" && navigator.canShare?.({files:[file]})) {
    try {
      await navigator.share({files:[file],title:"Build-a-Tree"});
      return "shared";
    } catch(error) {
      if(error?.name==="AbortError") return "cancelled";
      // Unsupported/expired activation: a local PNG download is always an option.
    }
  }
  download(file);
  return share?"fallback":"downloaded";
}
