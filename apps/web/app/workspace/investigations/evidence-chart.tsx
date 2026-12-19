import type {DemoAlert} from "../demo-alert";
const clock=new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Kolkata",hour:"2-digit",minute:"2-digit"});
export default function EvidenceChart({alert}:{alert:DemoAlert}){
  const readings=alert.readings;
  if(!readings.length)return <p>No interval readings available.</p>;
  const max=Math.max(.1,...readings.flatMap(r=>[r.power_kw,r.expected_kw??r.standby_kw]))*1.1;
  const times=readings.map(r=>Date.parse(r.start_ts));
  const x=(i:number)=>44+486*(times[i]-times[0])/Math.max(1,times[times.length-1]-times[0]);
  const y=(kw:number)=>212-180*kw/max;
  return <figure className="evidence-chart"><figcaption>Evidence · demand vs. {alert.kind==="rising_demand"?"matched reference":"expected standby"}</figcaption>
    <svg viewBox="0 0 560 250" role="img" aria-label="Observed and expected demand in kilowatts. Interval readings are listed below.">
      {[0,1,2,3,4].map(i=><g key={i}><line x1="44" x2="530" y1={y(i*max/4)} y2={y(i*max/4)}/><text x="36" y={y(i*max/4)+4} textAnchor="end">{(i*max/4).toFixed(1)}</text></g>)}
      {readings.map((r,i)=>i%Math.ceil(readings.length/6)===0&&<g key={r.start_ts}><line x1={x(i)} x2={x(i)} y1="32" y2="212"/><text x={x(i)} y="234" textAnchor="middle">{clock.format(times[i])}</text></g>)}
      {[false,true].map(observed=><polyline key={String(observed)} points={readings.map((r,i)=>x(i)+","+y(observed?r.power_kw:r.expected_kw??r.standby_kw)).join(" ")} fill="none" stroke={observed?"#b8430b":"#717747"} strokeWidth={observed?3.5:2.5} strokeDasharray={observed?undefined:"7 5"}/>)}
    </svg><small>━ Observed demand　┄ Expected demand　·　kW / IST</small></figure>;
}
