import {readFile} from "node:fs/promises";
export async function mlFetch(path,method="GET",timeout=6500){
  const key=(process.env.ML_SERVICE_KEY || await readFile(new URL("../../ml/.service-key",import.meta.url),"utf8")).trim();
  const base=new URL(process.env.ML_SERVICE_URL||"http://127.0.0.1:8017");
  if(!key||base.username||base.password||!["http:","https:"].includes(base.protocol))throw Error("Invalid ML configuration");
  if(base.protocol==="http:"&&!["localhost","127.0.0.1","[::1]"].includes(base.hostname))throw Error("Remote ML requires HTTPS");
  return fetch(base.origin+"/"+path,{method,headers:{"X-Service-Key":key},signal:AbortSignal.timeout(timeout),redirect:"error"});
}
