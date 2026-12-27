import test from "node:test";
import assert from "node:assert/strict";
import { buildSync } from "esbuild";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

const require = createRequire(import.meta.url);
const bundle = buildSync({
  entryPoints: [fileURLToPath(new URL("../src/components/dashboard/ScoreForecast.jsx",import.meta.url))],
  bundle:true,write:false,platform:"node",packages:"external",loader:{".css":"empty"},
  define:{"import.meta.env":"{}"}
});
function render(result, experimental=false) {
  const mod = {};
  const react = {...React,useState:value=>React.useState(value===null?result:value==="production" && experimental?"experimental":value)};
  new Function("module","require",bundle.outputFiles[0].text)(mod,name=>name==="react"?react:require(name));
  return renderToStaticMarkup(React.createElement(mod.exports.ScoreForecast,{token:"fixture"}));
}

test("score panel handles offline, empty, withheld and forecast history states",()=>{
  assert.match(render({failed:true}),/Forecast service unavailable/);
  assert.match(render({cards:[],minimum:3}),/at least 3/);
  const card = {family:"JEE",pattern:"JEE-264-66-10800-PCM",subjects:{physics:70},
    tips:[],factors:[],count:4,minimum:3,previous:70,average:66,maximum:264,status:"not_validated"};
  const withheld = render({cards:[card],history:[]});
  const combined = render({cards:[{...card,pattern:"JEE-40-10-3600-Physics",previous:999},card,card],history:[]});
  assert.equal((combined.match(/<h3>/g)||[]).length,2);
  assert.match(combined,/JEE Main/);
  assert.match(combined,/MHT-CET/);
  assert.doesNotMatch(combined,/999/);
  assert.match(withheld,/Withheld/);
  assert.match(withheld,/aria-pressed="true">Production/);
  const demo = render({cards:[{...card,status:"experimental",prediction:82,model:"Linear"}],
    history:[{pattern:card.pattern,created:"2026-01-01",prediction:80}]},true);
  assert.match(demo,/Experimental estimate/);
  assert.match(demo,/Trained on synthetic data/);
  assert.match(demo,/82/);
  assert.doesNotMatch(demo,/Forecast history/);
  assert.match(withheld,/70%/);
  const ready = render({cards:[{...card,status:"ready",prediction:76,factors:[["trend",3]]}],
    history:[{pattern:card.pattern,created:"2026-01-01",prediction:76,actual:79}]});
  for (const value of ["Forecast history","76","79","trend"]) assert.ok(ready.includes(value));
});
