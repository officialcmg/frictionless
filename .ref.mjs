import { chromium } from "@playwright/test"; import sharp from "sharp";
const d="/private/tmp/claude-501/s/706499206895/scratchpad/shots/";
const b=await chromium.launch({channel:"chrome"});
for(const [w,h] of [[1440,1036],[390,900]]){const p=await b.newPage({viewport:{width:w,height:h}});await p.goto("file:///Users/chrismg/Developer/projects/frictionless/docs/design/index.html#home");await p.waitForTimeout(700);
const f=p.locator(".frame");await f.screenshot({path:`${d}ref-home-${w}.png`});
console.log(w,await p.evaluate(()=>{const r=s=>{const e=document.querySelector(".frame "+s);if(!e)return null;const a=e.getBoundingClientRect(),f=document.querySelector(".frame").getBoundingClientRect();return [a.x-f.x,a.y-f.y,a.width,a.height].map(Math.round)};return JSON.stringify({top:r(".top"),hero:r(".hero"),h1:r(".hero h1"),p:r(".hero p"),cta:r(".hero .primary"),portrait:r(".portrait"),chapter:r(".chapter")})}));}
await b.close();
const m=await sharp("docs/design/assets/original.png").metadata();console.log(m.width,m.height);
await sharp("docs/design/assets/original.png").resize({width:1400}).png().toFile(d+"original.png");
await sharp(d+"ref-home-1440.png").extract({left:0,top:0,width:1440,height:820}).toFile(d+"ref-hero.png");
