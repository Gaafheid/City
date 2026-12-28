import type { HighlightCategory } from '@/types';

export const LOCALES = ['en', 'nl'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'en';
export const LOCALE_COOKIE = 'lang';

/** English names of the languages, for the highlight prompt. */
export const LANGUAGE_NAMES: Record<Locale, string> = { en: 'English', nl: 'Dutch' };

export function isLocale(value: unknown): value is Locale {
  return LOCALES.includes(value as Locale);
}

/** The visitor's own choice wins, then the browser's language order. */
export function pickLocale(cookie: string | undefined, acceptLanguage: string | null): Locale {
  if (isLocale(cookie)) return cookie;
  const preferred = (acceptLanguage ?? '').split(',')
    .map((part) => {
      const [tag, ...params] = part.trim().split(';');
      const q = params.map((param) => param.trim()).find((param) => param.startsWith('q='));
      return { language: tag.toLowerCase().split('-')[0], q: q ? parseFloat(q.slice(2)) : 1 };
    })
    .filter(({ language, q }) => isLocale(language) && q > 0)
    .sort((a, b) => b.q - a.q)[0];
  return (preferred?.language as Locale | undefined) ?? DEFAULT_LOCALE;
}

export type ErrorCode =
  | 'invalid' | 'unavailable' | 'rate_limited' | 'generation_failed' | 'too_few' | 'no_more' | 'timeout' | 'unknown';

const en = {
  metaTitle: 'View the Town — Explore cities through their stories',
  metaDescription: 'Discover a city through its essential places and the stories behind them. Plan a walk, then explore at your own pace.',
  language: 'Language',
  tagline: 'Your AI city guide for curious walkers.',
  appIntro: ['Type a place. Get the must-see highlights.', 'Walk around — get the story when you arrive.'],
  features: [
    { icon: '🔍', title: 'Choose a town', desc: 'Discover highlights around its centre' },
    { icon: '🗺️', title: 'See them on a map', desc: 'Interactive map with colour-coded pins' },
    { icon: '📍', title: 'Walk up — get the story', desc: 'Background info appears automatically when you arrive' },
  ],
  addToHome: 'Add to Home Screen',
  installApp: 'Install App',
  installTitle: 'How to add to Home Screen',
  installSteps: [
    { text: 'Tap the Share button', sub: '(the square with an arrow, at the bottom of Safari)' },
    { text: 'Scroll down and tap', sub: '"Add to Home Screen"' },
    { text: 'Tap "Add"', sub: 'The app icon appears on your home screen' },
  ],
  installHint: 'Share button is in the toolbar below',
  searchLabel: 'Search for a town, city or island',
  searchPlaceholder: 'e.g. Amsterdam, Rome, Ameland…',
  noPlaces: 'No places found — try a different spelling.',
  searchWider: 'Search more widely',
  selectPlace: 'Select a place from the list to continue.',
  clearSelection: 'Clear selection',
  loading: 'Loading…',
  findHighlights: 'Find Highlights →',
  loadingSteps: ['Researching the best spots…', 'Pinning highlights on the map…', 'Building your city guide…', 'Getting GPS ready…'],
  somethingWrong: 'Something went wrong',
  tryAnother: 'Try Another Place',
  tryAgain: 'Try again',
  back: 'Back',
  highlightCount: (count: number) => `${count} highlights`,
  loadMore: 'Load more highlights',
  chooseCategories: 'Choose up to two categories.',
  closePicker: 'Close category picker',
  loadingMore: 'Loading more…',
  loadHighlights: 'Load highlights',
  dismissStart: 'Dismiss starting point',
  startHere: 'Start here',
  nearYou: 'Near you',
  nearCentre: 'Near the town centre',
  findingLocation: 'Finding your location…',
  useLocation: 'Use my location',
  stopTracking: 'Stop tracking',
  startTracking: 'Start tracking location',
  locationDenied: 'Location access denied. Enable it in Settings → Safari → Location.',
  locationFailed: 'Could not get your location. Please try again.',
  nearby: 'Nearby',
  info: 'Info',
  close: 'Close',
  hours: 'Hours',
  entry: 'Entry',
  background: 'Background',
  tip: 'Tip',
  directions: 'Get Walking Directions',
  markVisited: 'Mark as visited',
  visitedQuestion: 'Visited · Was it worth the stop?',
  stars: (count: number) => `${count} stars`,
  feedbackLabel: 'Optional private feedback',
  feedbackPlaceholder: 'Optional private comment',
  words: 'words',
  saveFeedback: 'Save feedback',
  feedbackSaved: 'Feedback saved.',
  feedbackFailed: 'Could not save feedback. Please try again.',
  storageBlocked: 'Allow browser storage to save your visit.',
  categories: {
    monument: 'Monument', museum: 'Museum', church: 'Church', viewpoint: 'Viewpoint', market: 'Market',
    park: 'Park', restaurant: 'Restaurant', neighbourhood: 'Neighbourhood', other: 'Point of Interest',
  } as Record<HighlightCategory, string>,
  errors: {
    invalid: 'That search was not valid. Please try again.',
    unavailable: 'Highlights are temporarily unavailable.',
    rate_limited: 'Too many searches. Please try again in a minute.',
    generation_failed: 'Failed to generate highlights. Please try again.',
    too_few: 'Could not find reliable highlights for this place. Please try again or try a nearby town.',
    no_more: 'Could not find more places in those categories. Try another category.',
    timeout: 'This place took too long to load. Please try again.',
    unknown: 'Failed to load highlights.',
  } as Record<ErrorCode, string>,
};

export type Messages = typeof en;

const nl: Messages = {
  metaTitle: 'View the Town — Ontdek steden door hun verhalen',
  metaDescription: 'Ontdek een stad via de belangrijkste plekken en de verhalen erachter. Plan een wandeling en verken in je eigen tempo.',
  language: 'Taal',
  tagline: 'Jouw AI-stadsgids voor nieuwsgierige wandelaars.',
  appIntro: ['Typ een plaats. Bekijk de hoogtepunten.', 'Wandel rond en krijg het verhaal zodra je er bent.'],
  features: [
    { icon: '🔍', title: 'Kies een plaats', desc: 'Ontdek hoogtepunten rond het centrum' },
    { icon: '🗺️', title: 'Bekijk ze op de kaart', desc: 'Interactieve kaart met een kleur per categorie' },
    { icon: '📍', title: 'Loop erheen en krijg het verhaal', desc: 'Achtergrondinformatie verschijnt vanzelf als je aankomt' },
  ],
  addToHome: 'Zet op beginscherm',
  installApp: 'App installeren',
  installTitle: 'Zo zet je de app op je beginscherm',
  installSteps: [
    { text: 'Tik op de deelknop', sub: '(het vierkant met een pijl, onderin Safari)' },
    { text: 'Scrol omlaag en tik op', sub: '"Zet op beginscherm"' },
    { text: 'Tik op "Voeg toe"', sub: 'Het app-icoon verschijnt op je beginscherm' },
  ],
  installHint: 'De deelknop staat in de balk hieronder',
  searchLabel: 'Zoek een dorp, stad of eiland',
  searchPlaceholder: 'bijv. Amsterdam, Rome, Ameland…',
  noPlaces: 'Geen plaatsen gevonden. Probeer een andere spelling.',
  searchWider: 'Zoek uitgebreider',
  selectPlace: 'Kies een plaats uit de lijst om verder te gaan.',
  clearSelection: 'Keuze wissen',
  loading: 'Laden…',
  findHighlights: 'Vind hoogtepunten →',
  loadingSteps: ['De mooiste plekken zoeken…', 'Hoogtepunten op de kaart zetten…', 'Je gids samenstellen…', 'GPS klaarzetten…'],
  somethingWrong: 'Er ging iets mis',
  tryAnother: 'Probeer een andere plaats',
  tryAgain: 'Probeer opnieuw',
  back: 'Terug',
  highlightCount: (count) => `${count} hoogtepunten`,
  loadMore: 'Meer hoogtepunten laden',
  chooseCategories: 'Kies maximaal twee categorieën.',
  closePicker: 'Categorieën sluiten',
  loadingMore: 'Meer laden…',
  loadHighlights: 'Hoogtepunten laden',
  dismissStart: 'Startpunt sluiten',
  startHere: 'Begin hier',
  nearYou: 'Bij jou in de buurt',
  nearCentre: 'Bij het centrum',
  findingLocation: 'Je locatie bepalen…',
  useLocation: 'Gebruik mijn locatie',
  stopTracking: 'Stop met volgen',
  startTracking: 'Volg mijn locatie',
  locationDenied: 'Geen toegang tot je locatie. Zet dit aan via Instellingen → Safari → Locatie.',
  locationFailed: 'Je locatie kon niet worden bepaald. Probeer het opnieuw.',
  nearby: 'Dichtbij',
  info: 'Info',
  close: 'Sluiten',
  hours: 'Openingstijden',
  entry: 'Entree',
  background: 'Achtergrond',
  tip: 'Tip',
  directions: 'Wandelroute openen',
  markVisited: 'Markeer als bezocht',
  visitedQuestion: 'Bezocht · Was het de moeite waard?',
  stars: (count) => (count === 1 ? '1 ster' : `${count} sterren`),
  feedbackLabel: 'Optionele privéfeedback',
  feedbackPlaceholder: 'Optionele privéopmerking',
  words: 'woorden',
  saveFeedback: 'Feedback opslaan',
  feedbackSaved: 'Feedback opgeslagen.',
  feedbackFailed: 'Feedback opslaan is niet gelukt. Probeer het opnieuw.',
  storageBlocked: 'Sta browseropslag toe om je bezoek te bewaren.',
  categories: {
    monument: 'Monument', museum: 'Museum', church: 'Kerk', viewpoint: 'Uitzichtpunt', market: 'Markt',
    park: 'Park', restaurant: 'Restaurant', neighbourhood: 'Buurt', other: 'Bezienswaardigheid',
  },
  errors: {
    invalid: 'Deze zoekopdracht klopt niet. Probeer het opnieuw.',
    unavailable: 'Hoogtepunten zijn tijdelijk niet beschikbaar.',
    rate_limited: 'Te veel zoekopdrachten. Probeer het over een minuut opnieuw.',
    generation_failed: 'Hoogtepunten ophalen is niet gelukt. Probeer het opnieuw.',
    too_few: 'Geen betrouwbare hoogtepunten gevonden voor deze plaats. Probeer het opnieuw of kies een plaats in de buurt.',
    no_more: 'Geen andere plekken gevonden in deze categorieën. Probeer een andere categorie.',
    timeout: 'Het laden duurde te lang. Probeer het opnieuw.',
    unknown: 'Hoogtepunten laden is niet gelukt.',
  },
};

export const MESSAGES: Record<Locale, Messages> = { en, nl };
