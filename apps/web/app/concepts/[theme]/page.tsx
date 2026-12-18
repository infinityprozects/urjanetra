import Link from "next/link";
import {notFound} from "next/navigation";
import {directions,type Theme} from "../directions";
import {MeterIndex,CapacityExample,TariffExample} from "../instruments";

const lab="/workspace/lab?scope=demo", twin="/workspace/twin?view=live&source=education", budget="/workspace/optimization?view=budget&scope=demo";
function Photo({theme}:{theme:Theme}){
  return <img className="un-photo" src={"/concepts/"+theme+".webp"} width="1400" height="933" fetchPriority="high" alt={directions[theme].alt}/>;
}
function Header(){
  return <header className="un-head"><Link className="un-brand" href="/"><i aria-hidden="true"/>Urja Netra</Link>
    <nav aria-label="Landing navigation"><Link href="/concepts">All concepts</Link><Link href="/auth">Sign in ↗</Link></nav></header>;
}
function Footer(){return <footer className="un-foot"><span>Urja Netra · Energy simulation</span><Link href="/setup">Set up your site ↗</Link></footer>;}
function Campus(){return <>
  <div className="campus-intro"><div><p className="un-kicker">Campus field notes</p><h1>After the last bell.</h1></div>
    <div><p>A classroom empties. Its meter keeps climbing. Follow one after-hours load from the first reading to a corrective replay.</p>
    <Link className="un-action" href={lab}>Run the campus demo <span>↗</span></Link></div></div>
  <figure className="campus-figure"><Photo theme="campus"/><figcaption>Campus study <span>After-hours electricity use</span></figcaption></figure>
  <div className="campus-story"><h2>Trace the incident</h2><div><Link href={twin}>Read the room meter ↗</Link><p>Compare the classroom with the lab and library.</p></div>
    <div><Link href="/workspace/investigations?scope=demo">Review the evidence ↗</Link><p>Inspect consecutive readings and check the operating schedule.</p></div></div></>;}
function Atlas(){return <>
  <div className="atlas-intro"><p className="un-kicker">Building energy atlas</p><h1>Your building,<br/>room by room.</h1>
    <p>Explore room demand on a floor plan. Move through past readings, then compare a proposed schedule in the digital twin.</p>
    <Link className="un-action" href={twin}>Open the campus twin <span>↗</span></Link></div>
  <div className="atlas-board"><figure><Photo theme="atlas"/><figcaption>Illustrative floor model</figcaption></figure><MeterIndex/></div>
  <div className="atlas-bottom"><h2>Explore another building</h2><div>{["residential","industrial","commercial"].map(s=><Link key={s} href={"/workspace/twin?view=live&source="+s}>{s} ↗</Link>)}</div></div></>;}
function Ledger(){return <>
  <div className="ledger-body"><div className="ledger-title"><p className="un-kicker">Electricity budgeting</p><h1>A budget for<br/>each shift.</h1><p>Price your site’s operating schedule. Find the smallest delay that meets your monthly target, and see the shortfall when it can’t.</p>
    <Link className="un-action" href={budget}>Explore reverse budgeting <span>↗</span></Link></div>
    <div className="ledger-image"><Photo theme="ledger"/></div><TariffExample/></div>
  <div className="ledger-note"><h2>Bring your own tariff</h2><p>Save your regular and reduced rates in Billing, then compare the month-end projection before approving a schedule.</p><Link href="/workspace/billing">Open Billing & Reports ↗</Link></div></>;}
function Works(){return <>
  <div className="works-hero"><Photo theme="works"/><div className="works-type"><p className="un-kicker">Industrial load planning</p><h1>Keep the shift<br/>under the limit.</h1><Link className="un-action" href="/workspace/optimization?view=rationing&scope=demo">Test a supply cut <span>↗</span></Link></div></div>
  <div className="works-console"><div><h2>When available power drops</h2><p>Protect fixed loads, move compatible work, and check the peak before approving a plan. This recorded three-room test preserved 120 activity-minutes.</p></div><CapacityExample/></div></>;}
export function generateStaticParams(){return Object.keys(directions).map(theme=>({theme}));}
export async function generateMetadata({params}:{params:Promise<{theme:string}>}){
  const {theme}=await params;return {title:Object.hasOwn(directions,theme)?directions[theme as Theme].name+" · Urja Netra":"Urja Netra"};
}
export default async function Direction({params}:{params:Promise<{theme:string}>}){
  const {theme}=await params;if(!Object.hasOwn(directions,theme))notFound();
  const Page={campus:Campus,atlas:Atlas,ledger:Ledger,works:Works}[theme as Theme];
  return <main id="main-content" className={"un-page un-"+theme}><div className="un-wrap"><Header/><Page/><Footer/></div></main>;
}
