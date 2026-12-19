import {simulationUrl} from "../simulation-url";

const headers={"Cache-Control":"no-store"};
export async function GET(request:Request){
  const sector=new URL(request.url).searchParams.get("sector") ?? "";
  if(!["education","residential","industrial","commercial"].includes(sector))return Response.json({message:"Choose a sector."},{status:400,headers});
  try{
    const res=await fetch(simulationUrl("/v1/chaos/preset/"+sector),{cache:"no-store",signal:AbortSignal.timeout(15000)});
    return Response.json(await res.json(),{status:res.status,headers});
  }catch{return Response.json({message:"Could not load the scenario preset."},{status:503,headers});}
}

export async function POST(request:Request){
  try{
    const body=await request.arrayBuffer();
    if(body.byteLength>80000)return Response.json({message:"The captured configuration is too large."},{status:413,headers});
    const res=await fetch(simulationUrl("/v1/chaos/evaluate"),{method:"POST",headers:{"Content-Type":"application/json"},body,cache:"no-store",signal:AbortSignal.timeout(60000)});
    const result=await res.json();
    return Response.json(res.ok?result:{message:typeof result.detail==="string"?result.detail:result.detail?.[0]?.msg??"Check the scenario constraints."},{status:res.status,headers});
  }catch{return Response.json({message:"The scenario evaluator is unavailable. Try again."},{status:503,headers});}
}
