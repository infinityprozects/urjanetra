type Sample = {start:string; kw:number; normal_kw:number; previous_kw:number};
const clock = new Intl.DateTimeFormat("en-GB",{hour:"2-digit",minute:"2-digit",timeZone:"Asia/Kolkata"});
export default function ProfileChart({rows,compact=false}:{rows:Sample[];compact?:boolean}){
  if(!rows.length)return <p>No completed hourly readings.</p>;
  const width=compact?380:780, height=compact?178:290, left=44, bottom=height-35;
  const max=Math.max(1,Math.ceil(Math.max(...rows.flatMap(r=>[r.kw,r.normal_kw,r.previous_kw]))));
  const x=(i:number)=>left+(width-left-24)*i/Math.max(1,rows.length-1);
  const y=(v:number)=>bottom-(bottom-20)*v/max;
  return <><svg className="profile-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Hourly average demand in kilowatts, recent, matched normal and previous day">
    {[0,1,2,3,4].map(i=><g key={i}><line x1={left} x2={width-24} y1={y(max*i/4)} y2={y(max*i/4)}/><text x={left-7} y={y(max*i/4)+4} textAnchor="end">{Number((max*i/4).toFixed(2))}</text></g>)}
    {rows.map((r,i)=>i%(compact?8:4)===0&&<g key={r.start}><line x1={x(i)} x2={x(i)} y1="20" y2={bottom}/><text x={x(i)} y={bottom+18} textAnchor="middle">{clock.format(new Date(r.start))}</text></g>)}
    {(["previous_kw","normal_kw","kw"] as const).map((k,i)=><polyline key={k} points={rows.map((r,j)=>x(j)+","+y(r[k])).join(" ")} fill="none" stroke={["#aaa196","#747843","#b8430b"][i]} strokeDasharray={i===1?"6 5":undefined} strokeWidth="2.8"/>)}
    </svg><small>Demand (kW) · Time (IST)</small>{!compact&&<div className="chart-key"><span>Recent 24h</span><span>Matched normal</span><span>Previous 24h</span></div>}</>;
}
