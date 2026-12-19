export const sectors = {
  residential: "Residential",
  education: "Education",
  industrial: "Industrial",
  commercial: "Commercial",
};
export type Sector = keyof typeof sectors;
export type Equipment = { name: string; standby_kw: number; additional_kw: number };
export type Footprint = { polygon?: [number,number][]; floor: number; x: number; z: number; width: number; depth: number };
export type PlacedRoom = { id: string; name: string; footprint: Footprint };
export type SiteRoom = { building?: string; meter_floor?: number; footprint?: Footprint; id: string; name: string; schedule_from: string | null; operating_windows?: [string, string][] | null; equipment: Equipment[] };
export type SiteTariff = { regular_paise: number; reduced_paise: number; reduced_start_min: number; reduced_end_min: number; reduced_enabled: boolean };
export type DemandPolicy = { limit_kw: number; consecutive: 1 | 2 | 3 | 6; observed: boolean; predicted: boolean };
export type Site = { demand_policy?: DemandPolicy | null; name: string; location: string; sector: Sector; rooms: SiteRoom[]; tariff?: SiteTariff };
export const defaultSiteTariff: SiteTariff = {
  regular_paise: 800, reduced_paise: 500, reduced_start_min: 1080, reduced_end_min: 1110, reduced_enabled: false,
};
export type Presets = Record<Sector, {
  name: string;
  rooms: (Omit<SiteRoom, "id"> & { schedule_label: string })[];
}>;

const key = "urja-site-config-v1";

export function loadSite(): Site | null {
  try {
    const site = JSON.parse(localStorage.getItem(key) ?? "null");
    return site && Object.hasOwn(sectors, site.sector) && Array.isArray(site.rooms) ? site : null;
  } catch { return null; }
}

export async function siteSnapshot(site: Site, signal?: AbortSignal) {
  const response = await fetch("/api/setup", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(site),
    signal,
    cache: "no-store",
  });
  const body = await response.json();
  if (!response.ok) throw new Error(body.message);
  return body;
}
