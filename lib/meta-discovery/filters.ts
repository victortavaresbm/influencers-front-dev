// Values Meta's Creator Discovery API accepts for each filter. Anything else
// fails the search, so the form offers only these.
// https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-facebook-login/creator-marketplace.md

// 0 is "no minimum"; it is not a valid maximum.
export const FOLLOWER_TIERS = [0, 10000, 25000, 50000, 75000, 100000, 250000, 1000000]

export const GENDERS = [
  { id: "female", label: "Feminino" },
  { id: "male", label: "Masculino" },
]

export const MAX_INTERESTS = 5
export const INTERESTS = [
  { id: "ANIMALS_AND_PETS", label: "Animais e pets" },
  { id: "VISUAL_ARTS_ARCHITECTURE_AND_CRAFTS", label: "Artes visuais, arquitetura e artesanato" },
  { id: "PERFORMING_ARTS", label: "Artes cênicas" },
  { id: "BEAUTY", label: "Beleza" },
  { id: "HOME_AND_GARDEN", label: "Casa e jardim" },
  { id: "SCIENCE_AND_TECH", label: "Ciência e tecnologia" },
  { id: "FOOD_AND_DRINK", label: "Comida e bebida" },
  { id: "EDUCATION_AND_LEARNING", label: "Educação" },
  { id: "SPORTS", label: "Esportes" },
  { id: "HOLIDAYS_AND_CELEBRATIONS", label: "Feriados e comemorações" },
  { id: "FITNESS_AND_WORKOUTS", label: "Fitness e treinos" },
  { id: "HISTORY_AND_PHILOSOPHY", label: "História e filosofia" },
  { id: "GAMES_PUZZLES_AND_PLAY", label: "Jogos e brincadeiras" },
  { id: "BOOKS_AND_LITERATURE", label: "Livros e literatura" },
  { id: "FASHION", label: "Moda" },
  { id: "MUSIC_AND_AUDIO", label: "Música e áudio" },
  { id: "BUSINESS_FINANCE_AND_ECONOMICS", label: "Negócios, finanças e economia" },
  { id: "TV_AND_MOVIES", label: "TV e filmes" },
  { id: "VEHICLES_AND_TRANSPORTATION", label: "Veículos e transporte" },
  { id: "TRAVEL_AND_LEISURE_ACTIVITIES", label: "Viagem e lazer" },
]

export function toggleInterest(selected: string[], id: string): string[] {
  if (selected.includes(id)) return selected.filter((i) => i !== id)
  return selected.length < MAX_INTERESTS ? [...selected, id] : selected
}

// ISO 3166-2 codes: "sp" in Brazil becomes "BR-SP". Without exactly one
// country the prefix is unknown, and the backend explains the rule.
export function stateCodes(states: string[], countries: string[]): string[] {
  return states.map((s) => {
    const code = s.toUpperCase()
    return code.includes("-") || countries.length !== 1 ? code : `${countries[0].toUpperCase()}-${code}`
  })
}
