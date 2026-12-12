export interface LatLon {
  lat: number;
  lon: number;
}

const COUNTRY_COORDS: Record<string, LatLon> = {
  india: { lat: 20.59, lon: 78.96 },
  'united states': { lat: 37.09, lon: -95.71 },
  usa: { lat: 37.09, lon: -95.71 },
  us: { lat: 37.09, lon: -95.71 },
  canada: { lat: 56.13, lon: -106.35 },
  'united kingdom': { lat: 55.38, lon: -3.44 },
  uk: { lat: 55.38, lon: -3.44 },
  germany: { lat: 51.17, lon: 10.45 },
  france: { lat: 46.23, lon: 2.21 },
  spain: { lat: 40.46, lon: -3.75 },
  italy: { lat: 41.87, lon: 12.57 },
  netherlands: { lat: 52.13, lon: 5.29 },
  sweden: { lat: 60.13, lon: 18.64 },
  poland: { lat: 51.92, lon: 19.15 },
  brazil: { lat: -14.24, lon: -51.93 },
  mexico: { lat: 23.63, lon: -102.55 },
  argentina: { lat: -38.42, lon: -63.62 },
  japan: { lat: 36.2, lon: 138.25 },
  'south korea': { lat: 35.91, lon: 127.77 },
  korea: { lat: 35.91, lon: 127.77 },
  china: { lat: 35.86, lon: 104.2 },
  singapore: { lat: 1.35, lon: 103.82 },
  australia: { lat: -25.27, lon: 133.78 },
  indonesia: { lat: -0.79, lon: 113.92 },
  nigeria: { lat: 9.08, lon: 8.68 },
  'south africa': { lat: -30.56, lon: 22.94 },
  egypt: { lat: 26.82, lon: 30.8 },
  turkey: { lat: 38.96, lon: 35.24 },
  uae: { lat: 23.42, lon: 53.85 },
  'united arab emirates': { lat: 23.42, lon: 53.85 },
  pakistan: { lat: 30.38, lon: 69.35 },
  bangladesh: { lat: 23.68, lon: 90.36 },
  vietnam: { lat: 14.06, lon: 108.28 },
  thailand: { lat: 15.87, lon: 100.99 },
  philippines: { lat: 12.88, lon: 121.77 },
};

// Real simplified Natural Earth world landmass polygons [lon, lat][]
export const WORLD_LAND_POLYGONS: [ number, number ][][] = [
  [[178.6,-16.64],[180.0,-16.56],[178.73,-17.01],[178.6,-16.64]],
  [[177.67,-17.38],[178.55,-18.15],[177.38,-18.16],[177.67,-17.38]],
  [[-122.84,49.0],[-125.62,50.42],[-127.85,52.33],[-130.51,54.29],[-135.48,59.79],[-141.0,60.31],[-140.99,69.71],[-129.11,69.78],[-121.47,69.8],[-113.9,68.4],[-106.15,68.8],[-96.12,68.24],[-95.21,71.92],[-89.22,69.26],[-82.62,69.66],[-85.77,66.56],[-94.24,60.9],[-92.3,57.09],[-82.27,55.15],[-79.91,51.21],[-76.54,56.53],[-78.11,62.32],[-69.59,61.06],[-64.58,60.34],[-55.68,52.15],[-66.4,50.23],[-71.1,46.82],[-64.17,48.74],[-60.52,47.01],[-65.36,43.55],[-67.14,45.14],[-71.51,45.01],[-82.44,41.68],[-82.55,45.35],[-91.64,48.14],[-122.84,49.0]],
  [[-80.75,72.06],[-68.79,70.53],[-61.85,66.86],[-68.78,63.75],[-78.56,64.57],[-72.65,67.28],[-88.68,70.41],[-85.83,73.8],[-80.75,72.06]],
  [[-91.59,81.89],[-79.31,83.13],[-61.85,82.63],[-71.18,79.8],[-75.39,78.53],[-80.56,76.18],[-89.49,76.47],[-85.09,79.35],[-91.59,81.89]],
  [[-122.84,49.0],[-94.82,49.39],[-82.55,45.35],[-74.87,45.0],[-67.79,47.07],[-70.82,42.33],[-74.91,38.94],[-75.73,35.55],[-80.06,26.88],[-81.71,25.87],[-85.11,29.64],[-89.41,29.16],[-97.53,25.84],[-103.94,29.27],[-114.72,32.72],[-120.62,34.61],[-124.4,40.31],[-124.69,48.18],[-122.84,49.0]],
  [[-140.99,69.71],[-141.0,60.31],[-135.48,59.79],[-139.87,59.54],[-148.02,59.98],[-154.23,58.15],[-164.94,54.57],[-162.52,59.99],[-164.56,63.15],[-168.11,65.67],[-166.2,68.88],[-156.58,71.36],[-140.99,69.71]],
  [[-117.13,32.54],[-111.02,31.33],[-99.02,26.37],[-97.14,25.87],[-94.43,18.14],[-90.28,21.0],[-87.05,21.54],[-87.84,18.26],[-91.75,16.07],[-92.23,14.54],[-96.56,15.65],[-105.49,19.95],[-112.23,28.95],[-117.13,32.54]],
  [[-46.76,82.63],[-27.1,83.52],[-12.21,81.29],[-19.6,75.25],[-21.75,70.66],[-39.81,65.46],[-43.38,60.1],[-51.63,63.63],[-50.87,69.93],[-58.59,75.52],[-73.3,78.04],[-62.23,81.32],[-46.76,82.63]],
  [[-69.59,-17.58],[-68.3,-26.9],[-70.54,-31.37],[-71.12,-36.66],[-72.15,-42.25],[-73.42,-49.32],[-68.15,-52.35],[-71.01,-55.05],[-75.61,-48.67],[-73.59,-37.16],[-70.37,-18.35],[-76.01,-14.65],[-81.25,-6.14],[-79.77,-2.66],[-77.13,3.85],[-77.47,8.52],[-74.91,11.08],[-71.4,12.38],[-64.89,10.08],[-59.76,8.37],[-53.96,5.76],[-51.32,4.2],[-48.62,-0.24],[-44.58,-2.69],[-35.6,-5.15],[-34.73,-7.34],[-38.67,-13.06],[-40.94,-21.94],[-47.65,-24.89],[-53.37,-33.77],[-56.22,-34.86],[-59.23,-38.72],[-65.12,-41.06],[-67.58,-46.3],[-69.14,-50.73],[-65.05,-54.7],[-74.66,-52.84],[-69.59,-17.58]],
  [[-9.03,41.88],[-9.39,43.03],[-1.9,43.42],[-4.59,48.68],[2.51,51.15],[8.53,54.96],[10.58,57.73],[12.37,56.11],[17.62,54.85],[23.48,53.91],[28.18,56.17],[31.52,62.87],[28.59,69.06],[41.06,67.46],[46.82,67.69],[60.55,69.85],[72.8,72.22],[86.82,73.94],[104.35,77.7],[123.26,73.74],[140.47,72.85],[160.94,69.44],[180.0,68.96],[180.0,64.98],[170.33,59.88],[162.12,54.86],[156.79,51.01],[155.91,56.77],[154.22,59.76],[142.2,59.04],[135.13,54.73],[140.06,48.45],[133.54,42.81],[129.46,36.78],[129.09,35.08],[126.49,34.39],[124.27,39.93],[121.64,40.95],[117.53,38.74],[122.36,37.45],[121.91,31.69],[118.66,24.55],[110.79,21.4],[108.88,15.28],[105.16,8.6],[100.1,13.41],[104.23,1.29],[98.19,15.12],[94.19,16.04],[92.3,21.48],[88.89,21.69],[82.19,16.56],[77.54,7.97],[72.63,21.36],[68.18,23.69],[61.5,25.08],[56.97,26.97],[50.15,26.69],[55.21,22.71],[59.81,22.31],[53.11,16.65],[43.48,12.64],[39.14,21.29],[34.63,28.06],[34.27,31.22],[36.74,36.82],[29.7,36.14],[26.17,39.46],[28.56,43.71],[34.96,46.27],[38.23,46.24],[39.96,43.43],[33.88,44.36],[28.0,42.01],[23.15,36.42],[18.38,40.36],[15.68,37.91],[10.2,43.92],[6.02,46.27],[2.09,41.23],[-2.15,36.67],[-8.9,36.87],[-9.03,41.88]],
  [[31.1,69.56],[28.17,71.19],[19.18,69.82],[4.99,61.97],[8.38,58.31],[12.94,55.36],[17.12,61.34],[23.9,66.01],[28.59,69.06],[31.1,69.56]],
  [[-3.09,53.4],[-5.01,58.63],[-1.96,57.68],[1.68,52.74],[-5.78,50.16],[-5.27,51.99],[-3.09,53.4]],
  [[-6.2,53.87],[-9.98,51.82],[-9.69,53.88],[-7.57,55.13],[-6.2,53.87]],
  [[141.88,39.18],[135.79,33.46],[131.33,31.45],[129.41,33.3],[136.72,37.3],[141.37,41.38],[141.88,39.18]],
  [[144.61,43.96],[143.18,42.0],[139.96,41.57],[141.97,45.55],[144.61,43.96]],
  [[81.79,7.52],[80.35,5.97],[79.7,8.2],[81.79,7.52]],
  [[103.44,-0.71],[105.82,-5.85],[95.29,5.48],[100.64,2.1],[103.44,-0.71]],
  [[106.05,-5.9],[115.71,-8.37],[105.37,-6.85],[106.05,-5.9]],
  [[117.88,4.14],[116.15,-4.01],[108.95,0.42],[114.2,4.53],[116.73,6.92],[117.88,4.14]],
  [[120.89,1.31],[125.24,1.42],[123.16,-5.34],[119.8,-5.67],[118.77,-2.8],[120.89,1.31]],
  [[141.0,-2.6],[147.65,-6.08],[150.69,-10.58],[142.63,-9.33],[137.61,-8.41],[130.52,-0.94],[141.0,-2.6]],
  [[-17.06,21.0],[-8.67,28.84],[-2.17,35.17],[8.42,36.95],[11.49,33.14],[20.85,32.71],[30.98,31.56],[34.92,29.5],[37.48,18.61],[42.35,12.54],[51.11,12.02],[41.59,-1.68],[40.32,-10.32],[34.79,-19.78],[32.83,-26.74],[28.22,-32.77],[20.07,-34.8],[18.38,-34.14],[14.26,-22.11],[11.73,-17.3],[12.18,-5.79],[8.8,-1.11],[5.9,4.26],[-2.86,4.99],[-7.71,4.36],[-13.7,12.59],[-17.63,14.73],[-17.06,21.0]],
  [[49.19,-12.04],[50.38,-15.71],[47.1,-24.94],[44.04,-24.99],[43.35,-22.78],[46.31,-15.78],[49.19,-12.04]],
  [[126.15,-32.22],[118.02,-35.06],[115.03,-34.2],[113.74,-22.48],[123.01,-16.41],[130.62,-12.54],[136.95,-12.35],[142.52,-10.67],[148.85,-20.39],[153.57,-28.11],[150.0,-37.43],[143.61,-38.81],[136.83,-35.26],[126.15,-32.22]],
  [[144.74,-40.7],[148.29,-40.88],[147.91,-43.21],[144.74,-40.7]],
  [[178.52,-37.7],[174.65,-41.28],[172.64,-34.53],[178.52,-37.7]],
  [[167.05,-45.11],[174.25,-41.35],[170.62,-45.91],[166.68,-46.22],[167.05,-45.11]],
];

export const CONTINENT_RINGS: LatLon[][] = WORLD_LAND_POLYGONS.map( ( poly ) =>
  poly.map( ( [ lon, lat ] ) => ( { lat, lon } ) )
);

const DEG_TO_RAD = Math.PI / 180;

const COUNTRY_ALIASES: Record<string, string> = {
  in: 'India',
  ind: 'India',
  india: 'India',
  indian: 'India',
  us: 'United States',
  usa: 'United States',
  'u.s.': 'United States',
  'u.s.a.': 'United States',
  'united states': 'United States',
  'united states of america': 'United States',
  american: 'United States',
  uk: 'United Kingdom',
  gb: 'United Kingdom',
  'great britain': 'United Kingdom',
  england: 'United Kingdom',
  'united kingdom': 'United Kingdom',
  british: 'United Kingdom',
  ca: 'Canada',
  can: 'Canada',
  canada: 'Canada',
  canadian: 'Canada',
  de: 'Germany',
  deu: 'Germany',
  germany: 'Germany',
  german: 'Germany',
  fr: 'France',
  fra: 'France',
  france: 'France',
  french: 'France',
  es: 'Spain',
  esp: 'Spain',
  spain: 'Spain',
  it: 'Italy',
  ita: 'Italy',
  italy: 'Italy',
  nl: 'Netherlands',
  netherlands: 'Netherlands',
  se: 'Sweden',
  sweden: 'Sweden',
  pl: 'Poland',
  poland: 'Poland',
  br: 'Brazil',
  bra: 'Brazil',
  brazil: 'Brazil',
  brazilian: 'Brazil',
  mx: 'Mexico',
  mexico: 'Mexico',
  ar: 'Argentina',
  argentina: 'Argentina',
  jp: 'Japan',
  jpn: 'Japan',
  japan: 'Japan',
  japanese: 'Japan',
  kr: 'South Korea',
  korea: 'South Korea',
  'south korea': 'South Korea',
  korean: 'South Korea',
  cn: 'China',
  chn: 'China',
  china: 'China',
  chinese: 'China',
  sg: 'Singapore',
  sgp: 'Singapore',
  singapore: 'Singapore',
  au: 'Australia',
  aus: 'Australia',
  australia: 'Australia',
  australian: 'Australia',
  id: 'Indonesia',
  indonesia: 'Indonesia',
  ng: 'Nigeria',
  nigeria: 'Nigeria',
  za: 'South Africa',
  'south africa': 'South Africa',
  eg: 'Egypt',
  egypt: 'Egypt',
  tr: 'Turkey',
  turkey: 'Turkey',
  turkiye: 'Turkey',
  ae: 'United Arab Emirates',
  uae: 'United Arab Emirates',
  'united arab emirates': 'United Arab Emirates',
  pk: 'Pakistan',
  pakistan: 'Pakistan',
  pakistani: 'Pakistan',
  bd: 'Bangladesh',
  bangladesh: 'Bangladesh',
  vn: 'Vietnam',
  vietnam: 'Vietnam',
  th: 'Thailand',
  thailand: 'Thailand',
  ph: 'Philippines',
  philippines: 'Philippines',
};

const CITY_COORDS: Record<string, LatLon> = {
  mumbai: { lat: 19.07, lon: 72.87 },
  delhi: { lat: 28.61, lon: 77.2 },
  'new delhi': { lat: 28.61, lon: 77.2 },
  bengaluru: { lat: 12.97, lon: 77.59 },
  bangalore: { lat: 12.97, lon: 77.59 },
  hyderabad: { lat: 17.38, lon: 78.48 },
  pune: { lat: 18.52, lon: 73.85 },
  chennai: { lat: 13.08, lon: 80.27 },
  kolkata: { lat: 22.57, lon: 88.36 },
  kanpur: { lat: 26.45, lon: 80.33 },
  lucknow: { lat: 26.85, lon: 80.95 },
  jaipur: { lat: 26.91, lon: 75.79 },
  ahmedabad: { lat: 23.02, lon: 72.57 },
  indore: { lat: 22.72, lon: 75.86 },
  bhopal: { lat: 23.26, lon: 77.41 },
  nagpur: { lat: 21.15, lon: 79.09 },
  patna: { lat: 25.59, lon: 85.14 },
  chandigarh: { lat: 30.73, lon: 76.78 },
  kochi: { lat: 9.93, lon: 76.26 },
  varanasi: { lat: 25.32, lon: 82.97 },
  noida: { lat: 28.53, lon: 77.39 },
  gurgaon: { lat: 28.46, lon: 77.03 },
  gurugram: { lat: 28.46, lon: 77.03 },
  'new york': { lat: 40.71, lon: -74.0 },
  'san francisco': { lat: 37.77, lon: -122.41 },
  'los angeles': { lat: 34.05, lon: -118.24 },
  chicago: { lat: 41.87, lon: -87.62 },
  boston: { lat: 42.36, lon: -71.05 },
  seattle: { lat: 47.6, lon: -122.33 },
  london: { lat: 51.5, lon: -0.12 },
  manchester: { lat: 53.48, lon: -2.24 },
  toronto: { lat: 43.65, lon: -79.38 },
  vancouver: { lat: 49.28, lon: -123.12 },
  berlin: { lat: 52.52, lon: 13.4 },
  munich: { lat: 48.13, lon: 11.58 },
  paris: { lat: 48.85, lon: 2.35 },
  madrid: { lat: 40.41, lon: -3.7 },
  rome: { lat: 41.9, lon: 12.49 },
  amsterdam: { lat: 52.36, lon: 4.9 },
  stockholm: { lat: 59.32, lon: 18.06 },
  warsaw: { lat: 52.22, lon: 21.01 },
  tokyo: { lat: 35.67, lon: 139.65 },
  osaka: { lat: 34.69, lon: 135.5 },
  seoul: { lat: 37.56, lon: 126.97 },
  singapore: { lat: 1.35, lon: 103.82 },
  sydney: { lat: -33.86, lon: 151.2 },
  melbourne: { lat: -37.81, lon: 144.96 },
  dubai: { lat: 25.2, lon: 55.27 },
  'abu dhabi': { lat: 24.45, lon: 54.37 },
  dhaka: { lat: 23.81, lon: 90.41 },
  lahore: { lat: 31.52, lon: 74.35 },
  karachi: { lat: 24.86, lon: 67.0 },
  'sao paulo': { lat: -23.55, lon: -46.63 },
  cairo: { lat: 30.04, lon: 31.23 },
  lagos: { lat: 6.52, lon: 3.37 },
  istanbul: { lat: 41.0, lon: 28.97 },
  bangkok: { lat: 13.75, lon: 100.5 },
  manila: { lat: 14.59, lon: 120.98 },
  jakarta: { lat: -6.2, lon: 106.84 },
};

export function normalizeCountryName( raw?: string | null ): string | null {
  if ( !raw ) return null;
  const trimmed = raw.trim().replace( /\s+/g, ' ' );
  if ( !trimmed ) return null;
  const lower = trimmed.toLowerCase();
  if ( COUNTRY_ALIASES[ lower ] ) return COUNTRY_ALIASES[ lower ];
  if ( lower === 'global' || lower === 'none' || lower === 'world' ) return null;
  return trimmed
    .split( ' ' )
    .map( ( word ) => ( word.length > 0 ? word[ 0 ].toUpperCase() + word.slice( 1 ) : '' ) )
    .join( ' ' );
}

export function getCountryAliases( country: string ): string[] {
  const canonical = normalizeCountryName( country );
  if ( !canonical ) return [ country.trim() ].filter( Boolean );
  const aliases = new Set<string>( [ canonical ] );
  for ( const [ rawKey, target ] of Object.entries( COUNTRY_ALIASES ) ) {
    if ( target === canonical && rawKey.length >= 2 ) {
      aliases.add( rawKey.length <= 3 ? rawKey.toUpperCase() : rawKey[ 0 ].toUpperCase() + rawKey.slice( 1 ) );
    }
  }
  return Array.from( aliases );
}

export function getCityCoords( country: string, city?: string | null ): LatLon {
  const cleanCity = ( city ?? '' ).trim().toLowerCase();
  if ( cleanCity && CITY_COORDS[ cleanCity ] ) {
    return CITY_COORDS[ cleanCity ];
  }
  const base = getCountryCoords( normalizeCountryName( country ) ?? country );
  if ( !cleanCity ) return base;
  let hash = 0;
  for ( let i = 0; i < cleanCity.length; i++ ) {
    hash = ( hash * 31 + cleanCity.charCodeAt( i ) ) >>> 0;
  }
  const dLat = ( ( hash % 60 ) - 30 ) * 0.08;
  const dLon = ( ( ( hash >> 6 ) % 60 ) - 30 ) * 0.08;
  return {
    lat: Math.max( -75, Math.min( 75, base.lat + dLat ) ),
    lon: Math.max( -175, Math.min( 175, base.lon + dLon ) ),
  };
}

export function getCountryCoords( country: string ): LatLon {
  const normalized = normalizeCountryName( country ) ?? country;
  const key = normalized.trim().toLowerCase();
  if ( COUNTRY_COORDS[ key ] ) return COUNTRY_COORDS[ key ];
  // Deterministic fallback inside mid-latitude land band when unmapped country name is entered manually
  let hash = 0;
  for ( let i = 0; i < key.length; i++ ) {
    hash = ( hash * 31 + key.charCodeAt( i ) ) >>> 0;
  }
  const lat = ( ( hash % 90 ) - 35 );
  const lon = ( ( ( hash >> 8 ) % 300 ) - 150 );
  return { lat, lon };
}

export interface ProjectedPoint {
  x: number;
  y: number;
  visible: boolean;
  depth: number;
}

export function projectOrthographic(
  point: LatLon,
  rotLonDeg: number,
  rotLatDeg: number,
  centerX: number,
  centerY: number,
  radius: number
): ProjectedPoint {
  const lat = point.lat * DEG_TO_RAD;
  const lon = point.lon * DEG_TO_RAD;
  const lat0 = rotLatDeg * DEG_TO_RAD;
  const lon0 = rotLonDeg * DEG_TO_RAD;

  const cosLat = Math.cos( lat );
  const sinLat = Math.sin( lat );
  const cosLat0 = Math.cos( lat0 );
  const sinLat0 = Math.sin( lat0 );
  const dLon = lon - lon0;

  const cosC = sinLat0 * sinLat + cosLat0 * cosLat * Math.cos( dLon );
  const x = centerX + radius * cosLat * Math.sin( dLon );
  const y = centerY - radius * ( cosLat0 * sinLat - sinLat0 * cosLat * Math.cos( dLon ) );

  return {
    x,
    y,
    visible: cosC >= -0.02,
    depth: cosC,
  };
}
