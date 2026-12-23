import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import compiler from "../src/index.js";

function request(route, assigned = false) {
  const acts = [1,2,3].map(number => ({
    number, title: "Act " + number, start_installment: number, end_installment: number,
    entry_pressure: "Pressure " + number, movement: "Movement " + number,
    exit_pressure: "Changed " + number, payoffs_owned: [], reserved_for_later_acts: [],
    installments: [{
      number, movement: `Opening: A missing traveler ${number}\nAct I: Searchers discover a blocked road\nAct II: A witness redirects the search\nAct III: The traveler returns safely`, reason: "Cause " + number,
      dramatic_focus: "Focus " + number, state_change: "Changed " + number,
      continuation_hook: "Hook " + number, continuation_hook_type: "decision",
      entry_pressure: "Pressure " + number, exit_pressure: "Changed " + number,
      pressure_delta: "Escalation", unresolved_pressures: [],
      boundary_reason: "Boundary", payoffs_owned: [], reserved_material: [],
      construction_receipt: {
        version: 1, candidate_id: `candidate-${number}`, constructed_before_planner_fields: true,
        question_order: ["What happens?", "What gets in the way?", "What's the consequence?", "What is left unresolved?"],
        answers: {
          what_happens: `A traveler ${number} disappears during a storm.`,
          what_gets_in_the_way: `A washed-out bridge blocks the search party's route ${number}.`,
          whats_the_consequence: `The group splits up and loses its only safe crossing ${number}.`,
          what_is_left_unresolved: `One searcher is stranded while the storm worsens ${number}.`
        },
        this_is_the_story_where: `This is where the searchers must rescue a missing traveler despite the storm ${number}.`
      },
      route_capacity_receipt: {
        version: 1, candidate_id: `candidate-${number}`, target_installment_route: route,
        route_scale_basis: `The linked rescue, conflict and aftermath sustain the full ${route} installment without padding.`,
        substantive_turns: [`The search reveals a second route ${number}.`, `The group loses its safe crossing ${number}.`],
        interacting_threads: [`The storm isolates one searcher ${number}.`, `The missing traveler's clue redirects the group ${number}.`],
        opening_directions: [`Return to the settlement ${number}.`, `Cross the flooded ravine ${number}.`],
        choice_altering_consequence: `A searcher is stranded and the group must choose whom to rescue first ${number}.`
      },
      ...(assigned ? { compiler_metadata: { pov_character_ids: ["p1"] } } : {})
    }]
  }));
  return {output_plan:"season_map",output_plan_version:1,render_mode:"normal",
    canonical_payload:{project_ref_id:1,season_number:1,title:"Test Season",status:"draft",
      installment_count:3,target_installment_route:route,start_condition:"Beginning",end_condition:"Ending",
      season_locks:[],continuity_handoff:[],acts,
      pov_utilization:[{character_id:"p1",character_name:"One",status:"season_active",
        required_this_season:true,installment_numbers:assigned?[1,2,3]:[],
        distinct_information_channel:"Unique",independent_season_arc:"Arc",
        consequential_decisions:["Decision"],season_handoff:"Handoff"}],
      options:[{number:1,action:"approve",label:"Approve the Season Map and continue to "+route+" planning"},
        {number:2,action:"revise",label:"Revise"},{number:3,action:"regenerate",label:"Regenerate"}]
    }
  };
}
async function compile(payload) {
  const response=await compiler.fetch(new Request("https://internal/compile",{
    method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(payload)
  }));
  return {status:response.status,body:await response.json()};
}
test("chaptered map accepts eligible POV roster without exact installment assignments",async()=>{
  const result=await compile(request("Chaptered Installment"));
  assert.equal(result.status,200,JSON.stringify(result.body.errors));
  assert.equal(result.body.ok,true);
});
test("long installment map defers POV assignment to chapters",async()=>{
  const result=await compile(request("Long Installment"));
  assert.equal(result.status,200,JSON.stringify(result.body.errors));
});
test("chapterless map retains installment POV allocation requirement",async()=>{
  const result=await compile(request("Chapterless"));
  assert.equal(result.status,422);
  assert.ok(result.body.errors.some(e=>e.code==="installment_missing_pov_assignment"));
});
test("chaptered map rejects an explicitly assigned inactive POV",async()=>{
  const payload=request("Chaptered Installment",true);
  payload.canonical_payload.pov_utilization[0].status="inactive_this_season";
  payload.canonical_payload.pov_utilization[0].required_this_season=false;
  payload.canonical_payload.pov_utilization[0].installment_numbers=[];
  const result=await compile(payload);
  assert.equal(result.status,422);
  assert.ok(result.body.errors.some(e=>e.code==="unavailable_pov_assigned"));
});

test("map rejects a single abbreviated movement",async()=>{
  const payload=request("Chaptered Installment");
  payload.canonical_payload.acts[0].installments[0].movement="A traveler returns.";
  const result=await compile(payload);
  assert.equal(result.status,422);
  assert.ok(result.body.errors.some(e=>e.code==="missing_minibook_structure"));
});
test("map rejects repeated movements",async()=>{
  const payload=request("Chaptered Installment");
  payload.canonical_payload.acts[0].installments[0].movement="Opening: Same\nAct I: Same\nAct II: Same\nAct III: Same";
  const result=await compile(payload);
  assert.equal(result.status,422);
  assert.ok(result.body.errors.some(e=>e.code==="invalid_minibook_movements"));
});
test("map preserves mini-book movements in rendered output",async()=>{
  const result=await compile(request("Chaptered Installment"));
  assert.equal(result.status,200,JSON.stringify(result.body.errors));
  for(const label of ["Opening:","Act I:","Act II:","Act III:"]) assert.ok(result.body.rendered_markdown.includes(label));
});


const natural = "Mara finds a marked grave beneath the collapsed wall. The foreman refuses to halt the excavation, so she persuades a witness to recover the burial ledger. The witness vanishes with the ledger, leaving Mara responsible for finding him before the next burial.";
const turns = [
 ["Discovery", "Mara finds a mark on the grave marker."],
 ["Obstruction", "The caretaker refuses to identify the burial."],
 ["Choice", "Mara persuades the witness to retrieve the ledger."],
 ["Complication", "The witness discovers a forged entry."],
 ["Reversal", "The witness vanishes before Mara can confront him."],
 ["Consequence", "Mara must account for the missing witness."],
 ["New pressure", "An unidentified mourner returns to the grave."]
];
function flexible(count) {
 return turns.slice(0,count).map(([name,body],i)=>i%2===0?`**${name}:** ${body}`:`### ${name}\n${body}`).join("\n");
}
function asMap(plan, route="Chaptered Installment") {
 const source=request(route), p=source.canonical_payload;
 if(plan==="season_map")return source;
 const installments=p.acts.flatMap(a=>a.installments);
 for(const i of installments)i.serial_engines_advanced=["e"];
 const active_engines=[{id:"e",title:"The missing ledger",current_pressure:"Burial records are disappearing.",reserved_payoff:"Identify the perpetrator."}];
 if(plan==="serial_with_season_map")return {...source,output_plan:plan,canonical_payload:{...p,active_engines}};
 return {...source,output_plan:plan,canonical_payload:{project_ref_id:p.project_ref_id,title:p.title,status:p.status,horizon_count:p.installment_count,installments,active_engines,continuity_handoff:[],options:p.options}};
}
const installmentsOf=payload=>payload.installments??payload.acts.flatMap(a=>a.installments);

for(const plan of ["season_map","serial_map","serial_with_season_map"]) {
 test(`${plan} accepts natural and flexible labelled movement, preserves exact values and all map receipts`,async()=>{
  const p=asMap(plan), installments=installmentsOf(p.canonical_payload);
  installments[0].movement=natural;installments[0].chapter_count=6;
  installments[1].movement=flexible(3);installments[1].chapter_count=1;
  installments[2].movement=flexible(7); // Old maps may omit optional chapter_count.
  for(const mode of ["normal","diagnostic"]){
   p.render_mode=mode;
   const r=await compile(p);assert.equal(r.status,200,JSON.stringify(r.body.errors));
   assert.equal(r.body.output_plan_version,1);
   assert.equal(r.body.receipt.compiler_version,"1.3.10");
   assert.equal(r.body.receipt.validator_version,4);
   assert.equal(r.body.receipt.movement_contract,"flexible_causal_v1");
   assert.equal(r.body.receipt.chapter_count_supported,true);
   assert.equal(r.body.receipt.map_evidence_receipt.construction_receipt_count,3);
   assert.equal(r.body.receipt.map_evidence_receipt.route_capacity_receipt_count,3);
   const normalized=installmentsOf(r.body.normalized_payload);
   assert.deepEqual(normalized.map(i=>i.movement),installments.map(i=>i.movement));
   assert.deepEqual(normalized.map(i=>i.chapter_count),[6,1,undefined]);
   assert.ok(!Object.hasOwn(normalized[2],"chapter_count"));
   assert.ok(r.body.rendered_markdown.includes(natural));
   assert.ok(r.body.rendered_markdown.includes(flexible(3)));
   assert.ok(r.body.rendered_markdown.includes(flexible(7)));
  }
 });
}
test("five flexible movements and a single complex natural sentence are accepted",async()=>{
 const p=request("Chaptered Installment");
 p.canonical_payload.acts[0].installments[0].movement=flexible(5);
 p.canonical_payload.acts[1].installments[0].movement="When the caretaker refuses entry, Mara recovers a discarded ledger but the incriminating page vanishes, leaving her to find the witness before the next burial.";
 const r=await compile(p);assert.equal(r.status,200,JSON.stringify(r.body.errors));
 assert.ok(r.body.rendered_markdown.includes(flexible(5)));
});
test("flexible movements still reject empty, skeletal, repeated or malformed story content",async()=>{
 const invalid=[
  ["", "missing_required_field"],
  ["Opening: Mara finds a grave.\nAct I:\nAct II: Mara tells the witness.", "invalid_minibook_movements"],
  ["Discovery: Mara finds a grave.\nDiscovery: Mara questions the witness.", "invalid_minibook_movements"],
  ["Mara discovers a grave. MARA DISCOVERS A GRAVE!", "invalid_minibook_movements"],
  ["Turn 1: TBD\nTurn 2: Mara recovers the ledger.", "invalid_minibook_movements"],
  ["What happens? What gets in the way? What's the consequence? What is left unresolved?", "missing_minibook_structure"],
  ["A traveler returns.", "missing_minibook_structure"],
  ["Opening: The grave opens.\nAct I: the grave opens!", "invalid_minibook_movements"]
 ];
 for(const [movement,code] of invalid){
  const p=request("Chaptered Installment");p.canonical_payload.acts[0].installments[0].movement=movement;
  const r=await compile(p);assert.equal(r.status,422,JSON.stringify({movement,errors:r.body.errors}));
  assert.ok(r.body.errors.some(e=>e.code===code),JSON.stringify({movement,errors:r.body.errors}));
 }
 const p=request("Chaptered Installment");
 p.canonical_payload.acts[0].installments[0].movement=natural;
 p.canonical_payload.acts[1].installments[0].movement=natural.toUpperCase();
 const r=await compile(p);assert.equal(r.status,422);
 assert.ok(r.body.errors.some(e=>e.code==="duplicate_installment_movement"));
});
test("chapter allocation is retained, never inferred, and must match locked map route capacity",async()=>{
 for(const [route,count] of [["Chaptered Installment",1],["Chaptered Installment",6],["Long Installment",7],["Long Installment",18]]){
  const p=request(route);p.canonical_payload.acts[0].installments[0].chapter_count=count;
  const r=await compile(p);assert.equal(r.status,200,JSON.stringify(r.body.errors));
  assert.equal(r.body.normalized_payload.acts[0].installments[0].chapter_count,count);
 }
 for(const [route,count,code] of [
  ["Chaptered Installment",7,"chapter_count_route_mismatch"],["Long Installment",6,"chapter_count_route_mismatch"],
  ["Chapterless",1,"chapter_count_route_mismatch"],["Chaptered Installment",0,"invalid_chapter_count"],
  ["Chaptered Installment",2.5,"invalid_chapter_count"],["Chaptered Installment","6","invalid_chapter_count"],
  ["Long Installment",null,"invalid_chapter_count"],["Chaptered Installment",-1,"invalid_chapter_count"]
 ]){
  const p=request(route,true);p.canonical_payload.acts[0].installments[0].chapter_count=count;
  const r=await compile(p);assert.equal(r.status,422);
  assert.ok(r.body.errors.some(e=>e.code===code),JSON.stringify({route,count,errors:r.body.errors}));
 }
});
test("26 chaptered installments retain individual causal movements, capacity receipts and explicit chapter counts",async()=>{
 const p=request("Chaptered Installment");const base=p.canonical_payload.acts[0].installments[0];
 const template=p.canonical_payload.acts[0];
 const acts=p.canonical_payload.acts=Array.from({length:5},(_,i)=>({...structuredClone(template),number:i+1,title:"Season turn "+(i+1),entry_pressure:"Outer pressure "+(i+1),exit_pressure:"Outer consequence "+(i+1)}));
 p.canonical_payload.installment_count=26;
 let next=1;
 for(let a=0;a<acts.length;a++){
  acts[a].start_installment=next;acts[a].installments=[];
  const end=[5,10,15,20,26][a];
  for(;next<=end;next++){
   const i=structuredClone(base);
   i.number=next;i.title=`Grave ${next}`;
   i.movement=`Mara finds the marker for Grave ${next}. The caretaker hides its record, so she follows the witness to an unmarked vault. A fresh entry ties Grave ${next} to the missing ledger and forces her to return after dark.`;
   i.chapter_count=1+(next%6);
   i.construction_receipt.candidate_id=i.route_capacity_receipt.candidate_id=`grave-${next}`;
   i.entry_pressure=`Unresolved grave ${next}`;
   i.exit_pressure=`Mara must investigate grave ${next} after dark.`;
   acts[a].installments.push(i);
  }
  acts[a].end_installment=end;
 }
 const r=await compile(p);assert.equal(r.status,200,JSON.stringify(r.body.errors));
 const normalized=installmentsOf(r.body.normalized_payload);
 assert.deepEqual(normalized.map(i=>i.number),Array.from({length:26},(_,i)=>i+1));
 assert.deepEqual(normalized.map(i=>i.chapter_count),Array.from({length:26},(_,i)=>1+((i+1)%6)));
 assert.equal(r.body.receipt.map_evidence_receipt.installment_count,26);
 assert.equal(r.body.receipt.map_evidence_receipt.construction_receipt_count,26);
 assert.equal(r.body.receipt.map_evidence_receipt.route_capacity_receipt_count,26);
 for(const i of normalized.slice(0,-1))assert.equal(i.next_sibling_start_state,normalized[i.number].entry_pressure);
});
test("health advertises compiler capability and unchanged plan contract",async()=>{
 const health=await compiler.fetch(new Request("https://internal/health"));
 assert.equal(health.status,200);
 assert.deepEqual(await health.json(),{ok:true,service:"story-architect-planning-compiler",version:"1.3.10",validator_version:4,movement_contract:"flexible_causal_v1",chapter_count_supported:true,map_capacity_contract_supported:"map_installment_dramatic_scope_v2",movement_group_contract_supported:"causal_3_5_7_v1"});
});


test("legacy labelled plan 1 normalized payload and rendered Markdown remain byte-identical to compiler 1.3.7",async()=>{
 // Frozen against the actual 1.3.7 source at its prior main commit.
 const expected={normal:"273495e09a1eeb5886c1bbb86ec216b1282fbb69ff1be68a5b9f8a921bbcf942",diagnostic:"871c4dc3da3150afecb623786bc82341e47733c7da8b1119f45a41c1f159c534"};
 for(const mode of Object.keys(expected)){
  const p=request("Chaptered Installment");p.render_mode=mode;
  const r=await compile(p);assert.equal(r.status,200,JSON.stringify(r.body.errors));
  assert.equal(createHash("sha256").update(r.body.rendered_markdown).digest("hex"),expected[mode]);
  assert.equal(createHash("sha256").update(JSON.stringify(r.body.normalized_payload)).digest("hex"),"fedc45ec7db3c063da8ee9a4cd91a74a80a4438258e09be28d9d02e91dd96b96");
 }
});

function adaptiveSeason(groupCount,count=26,lock=null,contract=true){
 const p=request("Chaptered Installment"),payload=p.canonical_payload,base=structuredClone(payload.acts[0].installments[0]),template=structuredClone(payload.acts[0]);
 payload.installment_count=count;if(contract)payload.movement_group_contract="causal_3_5_7_v1";if(lock!==null)payload.locked_movement_count=lock;
 // Purposely uneven natural partitions; no arithmetic equal-size requirement.
 let next=1;payload.acts=Array.from({length:groupCount},(_,i)=>{
  const a={...structuredClone(template),number:i+1,title:"Causal movement "+(i+1),entry_pressure:"Inherited pressure "+(i+1),exit_pressure:"Changed situation "+(i+1),start_installment:next,installments:[]};
  const end=i===groupCount-1?count:next+(i%2);
  for(;next<=end;next++){
   const u=structuredClone(base);u.number=next;u.movement=`Mara confronts the witness to grave ${next}. An unexpected claim forces her to choose whether to trust the caretaker or escort a witness into danger. The surviving record alters what Mara can prove about grave ${next}.`;u.entry_pressure="Inherited grave question "+next;u.exit_pressure="Changed grave question "+next;u.construction_receipt.candidate_id=u.route_capacity_receipt.candidate_id="grave-"+next;u.chapter_count=1+(next%6);a.installments.push(u);
  }
  a.end_installment=end;return a;
 });return p;
}
test("explicit fresh causal groups allow uneven 3, 5 and 7 movements on the same 26-installment map, preserve exact route/count",async()=>{
 for(const n of [3,5,7]){
  const p=adaptiveSeason(n);
  for(const mode of ["normal","diagnostic"]){
   p.render_mode=mode;const r=await compile(p);assert.equal(r.status,200,JSON.stringify(r.body.errors));
   assert.equal(r.body.normalized_payload.acts.length,n);assert.equal(r.body.normalized_payload.movement_group_contract,"causal_3_5_7_v1");
   assert.equal(r.body.receipt.movement_group_contract_supported,"causal_3_5_7_v1");assert.equal(r.body.receipt.movement_group_contract,"causal_3_5_7_v1");
   assert.equal(r.body.receipt.act_count,n);assert.deepEqual(installmentsOf(r.body.normalized_payload).map(x=>x.number),Array.from({length:26},(_,i)=>i+1));
   assert.equal(r.body.receipt.map_evidence_receipt.construction_receipt_count,26);assert.equal(r.body.receipt.map_evidence_receipt.route_capacity_receipt_count,26);
  }
 }
});
test("explicit causal group author count lock, malformed policy, unsupported count and old count-derived validation fail closed",async()=>{
 for(const n of [3,5,7]){const r=await compile(adaptiveSeason(n,26,n));assert.equal(r.status,200,JSON.stringify(r.body.errors));assert.equal(r.body.normalized_payload.locked_movement_count,n);assert.equal(r.body.receipt.locked_movement_count,n);}
 const invalid=[
  [adaptiveSeason(3,26,5),"wrong_act_count"],
  [adaptiveSeason(4),"wrong_movement_group_count"],
  [adaptiveSeason(3,26,7,false),"invalid_locked_movement_count"],
  [adaptiveSeason(3,26,4),"invalid_locked_movement_count"],
  [adaptiveSeason(3,26,"3"),"invalid_locked_movement_count"],
  [adaptiveSeason(3,26,null,false),"wrong_act_count"],
 ];
 const bad=adaptiveSeason(3);bad.canonical_payload.movement_group_contract="invented";invalid.push([bad,"invalid_movement_group_contract"]);
 for(const [p,code] of invalid){const r=await compile(p);assert.equal(r.status,422,JSON.stringify(r.body));assert.ok(r.body.errors.some(e=>e.code===code),JSON.stringify(r.body.errors));}
});
test("fresh flexible groups preserve old hard range, coverage, pressure and receipt checks",async()=>{
 const cases=[
  [p=>{p.acts[1].start_installment++;},"act_range_gap_or_overlap"],
  [p=>{p.acts[1].installments=[];},"empty_movement_group"],
  [p=>{p.acts[0].exit_pressure=p.acts[0].entry_pressure;},"unchanged_act_pressure"],
  [p=>{p.acts[2].installments[0].construction_receipt=null;},"missing_construction_receipt"],
 ];
 for(const [mutate,code] of cases){const p=adaptiveSeason(3);mutate(p.canonical_payload);const r=await compile(p);assert.equal(r.status,422,JSON.stringify(r.body));assert.ok(r.body.errors.some(e=>e.code===code),JSON.stringify(r.body.errors));}
});
test("marked count-free capacity contract is retained across every map route, rejects downstream structure",async()=>{
 for(const plan of ["season_map","serial_map","serial_with_season_map"]){
  for(const route of ["Chaptered Installment","Long Installment"]){
   const p=asMap(plan,route);p.canonical_payload.map_capacity_contract="map_installment_dramatic_scope_v2";
   const units=p.canonical_payload.installments??p.canonical_payload.acts.flatMap(a=>a.installments);
   for(const u of units){u.route_capacity_receipt.version=2;u.route_capacity_receipt.substantive_turns=u.route_capacity_receipt.substantive_turns.slice(0,1);u.route_capacity_receipt.interacting_threads=[];u.route_capacity_receipt.opening_directions=[];}
   const r=await compile(p);assert.equal(r.status,200,JSON.stringify(r.body.errors));assert.equal(r.body.receipt.map_capacity_contract,"map_installment_dramatic_scope_v2");assert.equal(r.body.receipt.chapter_count_authority,"downstream_only");assert.equal(r.body.normalized_payload.map_capacity_contract,p.canonical_payload.map_capacity_contract);
   units[0].chapter_count=6;const bad=await compile(p);assert.equal(bad.status,422);assert.equal(bad.body.errors[0].code,"map_downstream_scope_forbidden");
  }
 }
});
test("count-free route-capacity receipt cannot be inferred or detached from signed map scope",async()=>{
 const p=asMap("season_map");p.canonical_payload.acts[0].installments[0].route_capacity_receipt.version=2;
 assert.equal((await compile(p)).body.errors[0].code,"map_capacity_receipt_contract_mismatch");
 p.canonical_payload.map_capacity_contract="map_installment_dramatic_scope_v2";
 assert.equal((await compile(p)).body.errors[0].code,"map_capacity_receipt_contract_mismatch");
});
