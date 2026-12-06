'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {spawn}=require('node:child_process');
const root=path.resolve(__dirname,'..'),images='D:/Warframe/warframe-content/images/mod-artwork-images';
const renderer=path.join(root,'scripts/render-independent-mod-card.py');
const pending=new Map();let sources;
function sha(bytes){return crypto.createHash('sha256').update(bytes).digest('hex');}
async function artwork(uniqueName){
  sources ||= JSON.parse(fs.readFileSync(path.join(root,'knowledge/assets/mod-artwork-sources.json'),'utf8')).items;
  const item=sources[uniqueName];if(!item)return null;
  const file=path.join(images,item.imageName);fs.mkdirSync(images,{recursive:true});
  if(!fs.existsSync(file)){
    let response;
    try {
      response=await fetch(item.sourceUrl,{signal:AbortSignal.timeout(12000)});
    } catch (error) {
      console.warn('Mod artwork unavailable; using reviewed card source', uniqueName, error.cause?.code || error.message);
      return null;
    }
    if(!response.ok){console.warn('Mod artwork unavailable; using reviewed card source',uniqueName,'HTTP '+response.status);return null;}
    const bytes=Buffer.from(await response.arrayBuffer());
    if(bytes.length<128 || bytes.length>10*1024*1024)throw new Error('独立插画大小异常');
    const temporary=file+'.'+process.pid+'.tmp';fs.writeFileSync(temporary,bytes);fs.renameSync(temporary,file);
  }
  return {file,hash:sha(fs.readFileSync(file)),item};
}
function run(args){return new Promise((resolve,reject)=>{const child=spawn('D:/Python312/python.exe',[renderer,...args],{windowsHide:true,env:{...process.env,PYTHONUTF8:'1'},stdio:['ignore','pipe','pipe']});let error='';const timer=setTimeout(()=>{child.kill();reject(new Error('独立插画卡片渲染超时'));},35000);child.stdout.on('data',x=>{error=(error+x).slice(-3000);});child.stderr.on('data',x=>{error=(error+x).slice(-3000);});child.on('error',e=>{clearTimeout(timer);reject(e);});child.on('close',code=>{clearTimeout(timer);code===0?resolve():reject(new Error(error));});});}
async function ensureIndependentModCard(payload,{hydrated,source,sourceHash,cardFaceLabel}){
  // Plexus exports provide a background texture, not the separate ability glyph.
  // Retain their dedicated complete face until that layer is available.
  // Stance faces also carry rendered glow/particle layers absent from the
  // exported base illustration. Preserve their source composition as a class.
  if ((hydrated.subject?.categoryRefs || []).some(category => ['plexusmod', 'stancemod'].includes(category))) return null;
  const uniqueName=hydrated.officialUniqueName||hydrated.subject?.officialUniqueName;
  const art=await artwork(uniqueName);if(!art)return null;
  // User-approved composed card: independent artwork, uniform fonts, narrow
  // feathering and a footer that follows the content. No old-card pixel-edit gate:
  // the geometry intentionally changes, so validate the composition report.
  const signature=sha(JSON.stringify({version:1,hydrated,sourceHash,artHash:art.hash,cardFaceLabel,renderer:fs.statSync(renderer).mtimeMs}));
  const dir=path.join('D:/Temp/mod-independent-cards',signature),output=path.join(dir,'card.png'),reportFile=path.join(dir,'report.json');
  if(!fs.existsSync(output)||!fs.existsSync(reportFile)){
    if(!pending.has(signature))pending.set(signature,(async()=>{
      fs.mkdirSync(dir,{recursive:true});const input=path.join(dir,'input.json');
      fs.writeFileSync(input,JSON.stringify({entry:hydrated,source,art:art.file,cardFaceLabel,output,report:reportFile}));
      await run(['--input',input]);
      const r=JSON.parse(fs.readFileSync(reportFile,'utf8'));
      if(r.method!=='independent-mod-artwork-v1'||r.bodyFontNativePx!==20||r.titleFontNativePx!==24||r.artworkSha256!==art.hash||r.sourceSha256!==sourceHash||r.cardNativeSize[0]!==250||!Number.isFinite(r.maxCardNativeHeight)||r.cardNativeSize[1]>r.maxCardNativeHeight||r.transitionHeight!==7||typeof r.descriptionTruncated!=='boolean'||r.visibleDescriptionLineCount<1)throw new Error('独立插画卡片布局校验失败');
    })().finally(()=>pending.delete(signature)));
    await pending.get(signature);
  }
  return {...payload,imagePath:output,modInfo:{...payload.modInfo,descriptionLines:require('./mod-description').modDescriptionLines(hydrated)}};
}
module.exports={ensureIndependentModCard};
