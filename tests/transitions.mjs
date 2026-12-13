const BASE="https://zwkalzafrswwrqauvevv.supabase.co", KEY="sb_publishable_O2J0yc20YzRIBHpiLMTqfA_SeQmDIWr";
const login=async(e,p)=>(await fetch(`${BASE}/auth/v1/token?grant_type=password`,{method:"POST",headers:{apikey:KEY,"content-type":"application/json"},body:JSON.stringify({email:e,password:p})}).then(r=>r.json())).access_token;
const rpc=async(t,fn,a)=>{const r=await fetch(`${BASE}/rest/v1/rpc/${fn}`,{method:"POST",headers:{authorization:`Bearer ${t}`,apikey:KEY,"content-type":"application/json"},body:JSON.stringify(a)});return {s:r.status,b:await r.text()}};
const get=async(t,q)=>fetch(`${BASE}/rest/v1/${q}`,{headers:{authorization:`Bearer ${t}`,apikey:KEY}}).then(r=>r.json());
// Run only against a DEMO/test panchayat: it creates a case and moves it through every status.
// Usage: API_KEY=<demo tenant key> SUP_EMAIL=.. SUP_PASS=.. OFF_EMAIL=.. OFF_PASS=.. node tests/transitions.mjs
const E=process.env; if(!E.API_KEY||!E.SUP_EMAIL||!E.SUP_PASS||!E.OFF_EMAIL||!E.OFF_PASS){console.error("Set API_KEY SUP_EMAIL SUP_PASS OFF_EMAIL OFF_PASS");process.exit(2)}
const sup=await login(E.SUP_EMAIL,E.SUP_PASS), el=await login(E.OFF_EMAIL,E.OFF_PASS);
const c=await fetch(`${BASE}/functions/v1/agent-api/create-case`,{method:"POST",headers:{authorization:`Bearer ${E.API_KEY}`,"content-type":"application/json"},body:JSON.stringify({description:"transition test, ignore (बिजली)",phone:"9111100001"})}).then(r=>r.json());
console.log("created",c.case_no,c.status);
const id=(await get(sup,`cases?case_no=eq.${c.case_no}&select=id,status,assignee_id`))[0];
const step=async(who,tok,st,note,expectOk=true)=>{const r=await rpc(tok,"case_set_status",{p_case:id.id,p_status:st,p_note:note??null});const now=(await get(sup,`cases?id=eq.${id.id}&select=status,reopened_count`))[0];const ok=(r.s<300)===expectOk;console.log(ok?"PASS":"FAIL",who,"->",st,"| http",r.s,r.s>=300?r.b.slice(0,90):"","| now",now.status,"reopens",now.reopened_count);};
await step("sup",sup,"in_progress");
await step("sup",sup,"assigned");            // put back
await step("sup",sup,"in_progress");
await step("sup",sup,"resolved",null,false);  // needs note
await step("sup",sup,"resolved","fixed the pole");
await step("sup",sup,"assigned",null,false);  // reopen needs note
await step("officer",el,"assigned","officer tries reopen",false);
await step("sup",sup,"assigned","reopen: still not working");
await step("sup",sup,"resolved","fixed again");
await step("sup",sup,"closed");
await step("sup",sup,"in_progress","reopen closed case");
await step("sup",sup,"closed",null,false);    // in_progress -> closed invalid
await step("sup",sup,"resolved","done");
await step("sup",sup,"closed");
