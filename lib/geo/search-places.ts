// Ranks places for the location search. Pure, for `node --test`.
import type { LocationPlace } from "../discovery/locations"

export function fold(value: string) {
  return value.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/['’`-]/g, " ").replace(/\s+/g, " ").trim()
}

// GeoNames has no Portuguese name in the plain list; these are the ones a
// Brazilian types differently.
const PORTUGUESE_NAME: Record<string, string> = {
  "New York City|US": "Nova York",
  "New Orleans|US": "Nova Orleans",
  "Philadelphia|US": "Filadélfia",
  "Mexico City|MX": "Cidade do México",
  "Guatemala City|GT": "Cidade da Guatemala",
  "Panama City|PA": "Cidade do Panamá",
  "Havana|CU": "Havana",
  "Bogotá|CO": "Bogotá",
  "Montevideo|UY": "Montevidéu",
  "Asunción|PY": "Assunção",
  "Lisbon|PT": "Lisboa",
  "London|GB": "Londres",
  "Edinburgh|GB": "Edimburgo",
  "Paris|FR": "Paris",
  "Marseille|FR": "Marselha",
  "Lyon|FR": "Lyon",
  "Madrid|ES": "Madri",
  "Sevilla|ES": "Sevilha",
  "Rome|IT": "Roma",
  "Milan|IT": "Milão",
  "Turin|IT": "Turim",
  "Naples|IT": "Nápoles",
  "Florence|IT": "Florença",
  "Venice|IT": "Veneza",
  "Berlin|DE": "Berlim",
  "Munich|DE": "Munique",
  "Köln|DE": "Colônia",
  "Hamburg|DE": "Hamburgo",
  "Geneva|CH": "Genebra",
  "Zürich|CH": "Zurique",
  "Vienna|AT": "Viena",
  "Brussels|BE": "Bruxelas",
  "Antwerpen|BE": "Antuérpia",
  "Copenhagen|DK": "Copenhague",
  "Stockholm|SE": "Estocolmo",
  "Warsaw|PL": "Varsóvia",
  "Prague|CZ": "Praga",
  "Athens|GR": "Atenas",
  "Moscow|RU": "Moscou",
  "Istanbul|TR": "Istambul",
  "Tokyo|JP": "Tóquio",
  "Seoul|KR": "Seul",
  "Beijing|CN": "Pequim",
  "Shanghai|CN": "Xangai",
  "New Delhi|IN": "Nova Délhi",
  "Singapore|SG": "Singapura",
  "Cairo|EG": "Cairo",
  "Johannesburg|ZA": "Joanesburgo",
  "Cape Town|ZA": "Cidade do Cabo",
}

export interface SearchablePlace extends LocationPlace {
  // Folded names the search matches, the shown one first.
  names: string[]
  // Bigger places first; lower is bigger.
  weight: number
}

const UNKNOWN_SIZE = 1_000_000

// rows: "name|region|country code", biggest first.
export function worldPlaces(rows: string[], countryName: (code: string) => string): SearchablePlace[] {
  return rows.map((row, index) => {
    const [original, region, code] = row.split("|")
    const name = PORTUGUESE_NAME[`${original}|${code}`] ?? original
    const country = countryName(code)
    return {
      id: `world-${index}`,
      kind: "city",
      name,
      uf: "",
      token: `city:${name}:${code}`,
      label: [name, region, country].filter(Boolean).join(", "),
      names: name === original ? [fold(name)] : [fold(name), fold(original)],
      weight: index,
    }
  })
}

// bySize: Brazilian cities as "name|UF", biggest first.
export function brazilPlaces(places: LocationPlace[], bySize: string[]): SearchablePlace[] {
  const size = new Map(bySize.map((row, index) => [fold(row), index]))
  return places.map((place) => ({
    ...place,
    names: [fold(place.name)],
    weight: place.kind === "city" ? (size.get(fold(`${place.name}|${place.uf}`)) ?? UNKNOWN_SIZE) : 0,
  }))
}

function match(place: SearchablePlace, query: string) {
  if (place.kind === "state" && place.uf.toLowerCase() === query) return 0
  if (place.names.includes(query)) return 0
  if (place.names.some((name) => name.startsWith(query))) return 1
  // Two letters in the middle of a name match almost anything.
  if (query.length > 2 && place.names.some((name) => name.includes(` ${query}`))) return 2
  if (query.length > 2 && place.names.some((name) => name.includes(query))) return 3
  return -1
}

const KIND_ORDER = { country: 0, state: 1, city: 2 }

// Brazil comes first among equals: a Marca here means "São Paulo", not "San Paulo".
export function searchPlaces(groups: SearchablePlace[][], text: string, limit = 8): LocationPlace[] {
  // "São Paulo, SP" and "São Paulo, Brasil" search the place before the comma.
  const query = fold(text.split(",")[0])
  if (query.length < 2) return []
  return groups
    .flatMap((places, group) => places.flatMap((place) => {
      const quality = match(place, query)
      return quality < 0 ? [] : [{ place, quality, group }]
    }))
    .sort((a, b) =>
      a.quality - b.quality ||
      a.group - b.group ||
      KIND_ORDER[a.place.kind] - KIND_ORDER[b.place.kind] ||
      a.place.weight - b.place.weight ||
      a.place.label.localeCompare(b.place.label, "pt"))
    .slice(0, limit)
    .map(({ place: { id, kind, name, uf, token, label } }) => ({ id, kind, name, uf, token, label }))
}
