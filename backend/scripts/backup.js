import {execFileSync} from "node:child_process";
import {randomUUID} from "node:crypto";
import {mkdirSync,chmodSync} from "node:fs";
import {join,resolve} from "node:path";
import mongoose from "mongoose";
import assert from "node:assert/strict";
import {prepareDatabase} from "../config/prepareDatabase.js";

// No credentials in process arguments. For real data, point the tools at a protected YAML config file.
const run=(tool,args)=>execFileSync(tool,args,{stdio:"inherit",timeout:1800000});
const [mode,dir,file]=process.argv.slice(2);
const unique=()=>randomUUID().replaceAll("-","");
function backup(config,folder){
  mkdirSync(folder,{recursive:true,mode:0o700});
  const archive=join(folder,"examedge-"+new Date().toISOString().replaceAll(":","-")+"-"+unique()+".archive.gz");
  run("mongodump",[...config,"--gzip","--archive="+archive,"--quiet"]);
  chmodSync(archive,0o600);
  return archive;
}
async function drill(folder){
  const source="examedge_check_"+unique(),target="examedge_restore_"+unique();
  const base="mongodb://127.0.0.1:27017/";
  await mongoose.connect(base+source,{autoIndex:false,serverSelectionTimeoutMS:5000});
  const db=mongoose.connection.db,restored=db.client.db(target);
  try{
    await prepareDatabase();
    const fixture={email:"backup@example.invalid",role:"student",name:"Restore test"};
    await db.collection("users").insertOne(fixture);
    const archive=backup(["--uri="+base+source],folder);
    assert.equal((await restored.listCollections().toArray()).length,0);
    run("mongorestore",["--uri="+base,"--archive="+archive,"--gzip","--nsFrom="+source+".*","--nsTo="+target+".*","--stopOnError","--quiet"]);
    assert.deepEqual(await restored.collection("users").findOne({_id:fixture._id}),fixture);
    for(const name of ["users","testattempts","payments","paymentorders","questions"]){
      const indexes=async d=>(await d.collection(name).indexes()).map(i=>[i.name,i.unique,i.partialFilterExpression]).sort();
      assert.deepEqual(await indexes(db),await indexes(restored));
    }
    console.log("Restore verified for disposable data and indexes");
  }finally{
    if(db.databaseName===source&&restored.databaseName===target){
      await restored.dropDatabase();
      await db.dropDatabase();
    }
    await mongoose.disconnect();
  }
}
process.umask(0o077);
if(mode==="drill"&&dir)await drill(resolve(dir));
else if(mode==="backup"&&dir&&file)console.log(backup(["--config="+resolve(file)],resolve(dir)));
else throw Error("Use drill <folder> or backup <folder> <private database tools YAML config>");
