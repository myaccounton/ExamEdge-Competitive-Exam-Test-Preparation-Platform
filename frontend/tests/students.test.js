import test from "node:test";
import assert from "node:assert/strict";
import { buildSync } from "esbuild";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

const require = createRequire(import.meta.url);
const bundle = buildSync({
  entryPoints: [fileURLToPath(new URL("../src/components/admin/StudentManagement.jsx",import.meta.url))],
  bundle:true,write:false,platform:"node",packages:"external",loader:{".css":"empty"},
  define:{"import.meta.env":"{}"}
});
function render(tab,part="Profile"){
  const mod={};
  const react={...React,useState:value=>React.useState(value==="Overview"?tab:value)};
  new Function("module","require",bundle.outputFiles[0].text)(mod,name=>name==="react"?react:require(name));
  const student={name:"Fixture",_id:"s",email:"fixture@example.invalid",target:"JEE_MAIN",grade:"11"};
  const data={student,parents:[],attempts:[
    {_id:"a",exam:"JEE Main",correctCount:1,wrongCount:1,totalMarks:100,score:42,fullMock:true},
    {_id:"b",exam:"JEE Main",practice:{mode:"personalized"},score:99,totalMarks:100}
  ],events:[{eventType:"tab_switch"}],payments:[{amount:500,status:"success",type:"full"}],purchases:[],
    subjects:[{label:"Physics",n:4,correct:1}],chapters:[{label:"Light",n:4,correct:1}],
    actions:[{action:"block",before:{banned:false},after:{banned:true},reason:"fixture reason"}],
    rows:[student],total:1,totals:{total:1}};
  return renderToStaticMarkup(React.createElement(mod.exports[part],{token:"fixture",data,f:{q:"",page:1,size:"10"}}));
}
test("student directory and profile tabs render without mixing practice into mock trends",()=>{
  assert.match(render("","Directory"),/Manage Fixture/);
  assert.match(render("Overview"),/fixture@example.invalid/);
  const stats=render("Performance");
  assert.match(stats,/42%/);assert.doesNotMatch(stats,/99%/);assert.match(stats,/Needs review/);
  assert.match(render("Test history"),/Personalized practice/);
  assert.match(render("Integrity"),/tab switch/);
  assert.match(render("Predictions"),/Experimental/);
  assert.match(render("Payments"),/Full access/);
  assert.match(render("Admin history"),/fixture reason/);
});
test("student CSV quotes cells and neutralizes spreadsheet formulas",async()=>{
  const mod={};new Function("module","require",bundle.outputFiles[0].text)(mod,require);
  let blob;
  const old=URL.createObjectURL;
  try{
    URL.createObjectURL=b=>{blob=b;return "blob:fixture"};
    global.document={createElement:()=>({click(){}})};
    mod.exports.csv("report",[['=SUM(1,2)','A "name"']]);
    assert.equal(await blob.text(),'"\'=SUM(1,2)","A ""name"""');
  }finally{URL.createObjectURL=old;delete global.document}
});
