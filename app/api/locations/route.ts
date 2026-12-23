import bySize from "@/lib/geo/brazil-cities-by-size.json"
import worldCities from "@/lib/geo/world-cities.json"
import { brazilPlaces, searchPlaces, worldPlaces, type SearchablePlace } from "@/lib/geo/search-places"
import type { LocationPlace } from "@/lib/discovery/locations"
import { withSession } from "@/lib/auth/require-session"
import { currentUserId } from "@/lib/auth/server-session"

interface IbgeState {
  id: number
  sigla: string
  nome: string
}

interface IbgeCity {
  id: number
  nome: string
  microrregiao?: {
    mesorregiao?: { UF?: { sigla?: string } }
  } | null
  "regiao-imediata"?: {
    "regiao-intermediaria"?: { UF?: { sigla?: string } }
  } | null
}

// Brazil comes from IBGE. Cities abroad (50 thousand people or more) and the
// order by size come from GeoNames (https://www.geonames.org), CC BY 4.0,
// bundled so the search depends on no key, quota or paid service.
const countryNames = new Intl.DisplayNames(["pt-BR"], { type: "region" })
const countryName = (code: string) => countryNames.of(code) ?? code

const countryPlace = (name: string) =>
  brazilPlaces([{ id: `country-${name}`, kind: "country", name, uf: "", token: `country:${name}`, label: name }], [])[0]

const cityCount = new Map<string, number>()
for (const row of worldCities) {
  const code = row.slice(row.lastIndexOf("|") + 1)
  cityCount.set(code, (cityCount.get(code) ?? 0) + 1)
}
const countries = [...cityCount].map(([code, cities]) => ({ place: countryPlace(countryName(code)), large: cities >= 5 }))
// Beside the Brazilian places; the small countries come after them, or "São"
// would list "São Vicente e Granadinas" before the city of São Paulo.
const LARGE_COUNTRIES = countries.filter((country) => country.large).map((country) => country.place)
const WORLD_PLACES = [
  ...countries.filter((country) => !country.large).map((country) => country.place),
  ...worldPlaces(worldCities, countryName),
]

let placesCache: SearchablePlace[] | null = null
let loading: Promise<SearchablePlace[]> | null = null

function cityUf(city: IbgeCity) {
  return city.microrregiao?.mesorregiao?.UF?.sigla
    ?? city["regiao-imediata"]?.["regiao-intermediaria"]?.UF?.sigla
    ?? ""
}

async function loadPlaces() {
  if (placesCache) return placesCache
  if (!loading) {
    loading = Promise.all([
      fetch("https://servicodados.ibge.gov.br/api/v1/localidades/estados?orderBy=nome", { next: { revalidate: 86400 } }),
      fetch("https://servicodados.ibge.gov.br/api/v1/localidades/municipios?orderBy=nome", { next: { revalidate: 86400 } }),
    ]).then(async ([statesResponse, citiesResponse]) => {
      if (!statesResponse.ok || !citiesResponse.ok) {
        throw new Error("IBGE unavailable")
      }
      const states = (await statesResponse.json()) as IbgeState[]
      const cities = (await citiesResponse.json()) as IbgeCity[]
      const places = brazilPlaces([
        { id: "country-Brasil", kind: "country" as const, name: "Brasil", uf: "", token: "country:Brasil", label: "Brasil" },
        ...states.map((state) => ({
          id: `state-${state.id}`,
          kind: "state" as const,
          name: state.nome,
          uf: state.sigla,
          token: `state:${state.sigla}:${state.nome}`,
          label: state.nome,
        })),
        ...cities.flatMap((city) => {
          const uf = cityUf(city)
          if (!uf) return []
          return [{
            id: `city-${city.id}`,
            kind: "city" as const,
            name: city.nome,
            uf,
            token: `city:${city.nome}:${uf}`,
            label: `${city.nome}, ${uf}`,
          }]
        }),
      ], bySize)
      placesCache = places
      return places
    }).finally(() => {
      loading = null
    })
  }
  return loading
}

// Refused without a session before any external call.
export const GET = withSession(currentUserId, async (request: Request) => {
  const query = new URL(request.url).searchParams.get("q")?.trim() ?? ""
  if (query.length < 2) return Response.json({ places: [] as LocationPlace[] })

  try {
    return Response.json({ places: searchPlaces([[...(await loadPlaces()), ...LARGE_COUNTRIES], WORLD_PLACES], query) })
  } catch {
    return Response.json({ error: "Não foi possível consultar as localidades do IBGE." }, { status: 502 })
  }
})
