export const filters={All:"All Tests",published:"Published",draft:"Drafts",scheduled:"Scheduled",archived:"Archived"};
export function status(test,now=Date.now()){
  if(test.state!=="published")return test.state;
  if(Date.parse(test.closes)<=now)return "expired";
  return Date.parse(test.opens)>now?"scheduled":"published";
}
export function group(test,now=Date.now()){
  const value=status(test,now);
  return value==="expired"?"archived":value;
}
export function active(test,now=Date.now()){
  return test.rows.filter(a=>a.status==="in_progress"&&(!a.endsAt||Date.parse(a.endsAt)>now));
}
export function summary(tests,now=Date.now()){
  const counts={"Total Tests":tests.length,Published:0,Drafts:0,Scheduled:0,"Live Attempts":0};
  for(const test of tests){
    const bucket=group(test,now);
    if(bucket!=="archived")counts[filters[bucket]]++;
    counts["Live Attempts"]+=active(test,now).length;
  }
  return counts;
}
