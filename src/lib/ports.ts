/**
 * Common superyacht ports, for picking a location without typing
 * coordinates. Positions are approximate (stored on a ~11 km grid anyway).
 */
export type Port = { label: string; lat: number; lng: number };

export const PORTS: Port[] = [
  // Western Mediterranean
  { label: 'Palma de Mallorca, Spain', lat: 39.57, lng: 2.64 },
  { label: 'Ibiza, Spain', lat: 38.91, lng: 1.44 },
  { label: 'Barcelona, Spain', lat: 41.38, lng: 2.18 },
  { label: 'Valencia, Spain', lat: 39.46, lng: -0.32 },
  { label: 'Puerto Banús, Spain', lat: 36.49, lng: -4.95 },
  { label: 'Gibraltar', lat: 36.14, lng: -5.35 },
  { label: 'Antibes, France', lat: 43.58, lng: 7.13 },
  { label: 'Cannes, France', lat: 43.55, lng: 7.02 },
  { label: 'Nice, France', lat: 43.7, lng: 7.29 },
  { label: 'Saint-Tropez, France', lat: 43.27, lng: 6.64 },
  { label: 'Monaco', lat: 43.73, lng: 7.42 },
  { label: 'Genoa, Italy', lat: 44.41, lng: 8.93 },
  { label: 'La Spezia, Italy', lat: 44.1, lng: 9.82 },
  { label: 'Viareggio, Italy', lat: 43.87, lng: 10.23 },
  { label: 'Porto Cervo, Italy', lat: 41.13, lng: 9.53 },
  { label: 'Naples, Italy', lat: 40.84, lng: 14.25 },
  { label: 'Valletta, Malta', lat: 35.9, lng: 14.51 },
  // Eastern Mediterranean
  { label: 'Split, Croatia', lat: 43.51, lng: 16.44 },
  { label: 'Dubrovnik, Croatia', lat: 42.65, lng: 18.09 },
  { label: 'Tivat, Montenegro', lat: 42.43, lng: 18.7 },
  { label: 'Athens (Piraeus), Greece', lat: 37.94, lng: 23.64 },
  { label: 'Mykonos, Greece', lat: 37.45, lng: 25.33 },
  { label: 'Bodrum, Türkiye', lat: 37.03, lng: 27.43 },
  { label: 'Göcek, Türkiye', lat: 36.75, lng: 28.94 },
  // Northern Europe
  { label: 'Southampton, UK', lat: 50.9, lng: -1.4 },
  { label: 'Amsterdam, Netherlands', lat: 52.37, lng: 4.9 },
  { label: 'Hamburg, Germany', lat: 53.55, lng: 9.99 },
  // Americas & Caribbean
  { label: 'Fort Lauderdale, USA', lat: 26.12, lng: -80.14 },
  { label: 'Miami, USA', lat: 25.77, lng: -80.19 },
  { label: 'Palm Beach, USA', lat: 26.71, lng: -80.05 },
  { label: 'Newport, USA', lat: 41.49, lng: -71.31 },
  { label: 'San Diego, USA', lat: 32.72, lng: -117.17 },
  { label: 'Nassau, Bahamas', lat: 25.08, lng: -77.34 },
  { label: 'St. Maarten', lat: 18.03, lng: -63.05 },
  { label: 'St. Barths', lat: 17.9, lng: -62.85 },
  { label: 'Antigua', lat: 17.01, lng: -61.77 },
  { label: 'Virgin Gorda, BVI', lat: 18.45, lng: -64.43 },
  { label: 'Panama City, Panama', lat: 8.95, lng: -79.55 },
  { label: 'Cabo San Lucas, Mexico', lat: 22.89, lng: -109.91 },
  // Middle East, Indian Ocean, Asia-Pacific, Africa
  { label: 'Dubai, UAE', lat: 25.08, lng: 55.14 },
  { label: 'Abu Dhabi, UAE', lat: 24.47, lng: 54.37 },
  { label: 'Malé, Maldives', lat: 4.18, lng: 73.51 },
  { label: 'Victoria, Seychelles', lat: -4.62, lng: 55.45 },
  { label: 'Phuket, Thailand', lat: 7.88, lng: 98.39 },
  { label: 'Singapore', lat: 1.27, lng: 103.82 },
  { label: 'Hong Kong', lat: 22.28, lng: 114.17 },
  { label: 'Sydney, Australia', lat: -33.86, lng: 151.21 },
  { label: 'Auckland, New Zealand', lat: -36.84, lng: 174.76 },
  { label: 'Papeete, Tahiti', lat: -17.54, lng: -149.57 },
  { label: 'Cape Town, South Africa', lat: -33.91, lng: 18.42 },
];

/** Ports whose name contains every word of the query (case/accent-insensitive). */
export function searchPorts(query: string, ports: Port[] = PORTS): Port[] {
  const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return ports;
  return ports.filter((p) => {
    const label = fold(p.label);
    return words.every((w) => label.includes(w));
  });
}
