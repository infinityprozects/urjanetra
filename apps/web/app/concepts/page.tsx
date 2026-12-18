import Link from "next/link";
import { directions, type Theme } from "./directions";

export const metadata={title:"Landing page concepts · Urja Netra"};
export default function Concepts() {
  return <main id="main-content" className="un-gallery"><header><b>Urja Netra</b><Link href="/">Current landing page ↗</Link></header>
    <h1>Four ways into Urja Netra.</h1><p>Choose the first decision you want a visitor to make.</p>
    <div>{(Object.keys(directions) as Theme[]).map(key=><Link key={key} href={"/concepts/"+key}><img src={"/concepts/"+key+".webp"} alt={directions[key].alt} width="1400" height="933"/>
      <h2>{directions[key].name} ↗</h2><p>{directions[key].description}</p></Link>)}</div></main>;
}
