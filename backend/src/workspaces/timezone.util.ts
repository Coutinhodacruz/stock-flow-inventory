/**
 * Zero-dependency offline IANA timezone resolver derived from `(country, city)`.
 *
 * Resolution priority:
 * 1. Exact `(country, city)` match for multi-timezone countries (US, Canada, Australia, Brazil, Mexico, Indonesia, Russia)
 * 2. Single-timezone country match (full name or 2-letter ISO code)
 * 3. Validated client/browser-detected IANA fallback (`Intl.DateTimeFormat().resolvedOptions().timeZone`)
 * 4. Primary default timezone for known multi-timezone countries
 * 5. `"UTC"`
 */

function normalizeKey(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const COUNTRY_ALIASES: Record<string, string> = {
  us: "united states",
  usa: "united states",
  "united states of america": "united states",
  uk: "united kingdom",
  gb: "united kingdom",
  "great britain": "united kingdom",
  england: "united kingdom",
  scotland: "united kingdom",
  wales: "united kingdom",
  uae: "united arab emirates",
  ng: "nigeria",
  gh: "ghana",
  ke: "kenya",
  za: "south africa",
  eg: "egypt",
  ma: "morocco",
  tz: "tanzania",
  ug: "uganda",
  rw: "rwanda",
  sn: "senegal",
  cm: "cameroon",
  ci: "cote d ivoire",
  "ivory coast": "cote d ivoire",
  et: "ethiopia",
  ie: "ireland",
  fr: "france",
  de: "germany",
  nl: "netherlands",
  holland: "netherlands",
  es: "spain",
  it: "italy",
  pt: "portugal",
  ae: "united arab emirates",
  sa: "saudi arabia",
  in: "india",
  sg: "singapore",
  my: "malaysia",
  ph: "philippines",
  jp: "japan",
  kr: "south korea",
  cn: "china",
  nz: "new zealand",
  ca: "canada",
  au: "australia",
  br: "brazil",
  mx: "mexico",
  id: "indonesia",
  ru: "russia",
};

const MULTI_ZONE_CITY_TIMEZONES: Record<string, string> = {
  // United States
  "united states|new york": "America/New_York",
  "united states|nyc": "America/New_York",
  "united states|brooklyn": "America/New_York",
  "united states|boston": "America/New_York",
  "united states|miami": "America/New_York",
  "united states|atlanta": "America/New_York",
  "united states|washington": "America/New_York",
  "united states|washington dc": "America/New_York",
  "united states|philadelphia": "America/New_York",
  "united states|charlotte": "America/New_York",
  "united states|orlando": "America/New_York",
  "united states|detroit": "America/Detroit",
  "united states|chicago": "America/Chicago",
  "united states|dallas": "America/Chicago",
  "united states|houston": "America/Chicago",
  "united states|austin": "America/Chicago",
  "united states|san antonio": "America/Chicago",
  "united states|nashville": "America/Chicago",
  "united states|minneapolis": "America/Chicago",
  "united states|new orleans": "America/Chicago",
  "united states|denver": "America/Denver",
  "united states|salt lake city": "America/Denver",
  "united states|boulder": "America/Denver",
  "united states|phoenix": "America/Phoenix",
  "united states|tucson": "America/Phoenix",
  "united states|los angeles": "America/Los_Angeles",
  "united states|san francisco": "America/Los_Angeles",
  "united states|san diego": "America/Los_Angeles",
  "united states|san jose": "America/Los_Angeles",
  "united states|seattle": "America/Los_Angeles",
  "united states|portland": "America/Los_Angeles",
  "united states|las vegas": "America/Los_Angeles",
  "united states|anchorage": "America/Anchorage",
  "united states|honolulu": "Pacific/Honolulu",

  // Canada
  "canada|toronto": "America/Toronto",
  "canada|ottawa": "America/Toronto",
  "canada|montreal": "America/Toronto",
  "canada|halifax": "America/Halifax",
  "canada|winnipeg": "America/Winnipeg",
  "canada|calgary": "America/Edmonton",
  "canada|edmonton": "America/Edmonton",
  "canada|vancouver": "America/Vancouver",
  "canada|victoria": "America/Vancouver",

  // Australia
  "australia|sydney": "Australia/Sydney",
  "australia|melbourne": "Australia/Melbourne",
  "australia|canberra": "Australia/Sydney",
  "australia|brisbane": "Australia/Brisbane",
  "australia|gold coast": "Australia/Brisbane",
  "australia|adelaide": "Australia/Adelaide",
  "australia|darwin": "Australia/Darwin",
  "australia|perth": "Australia/Perth",
  "australia|hobart": "Australia/Hobart",

  // Brazil
  "brazil|sao paulo": "America/Sao_Paulo",
  "brazil|rio de janeiro": "America/Sao_Paulo",
  "brazil|brasilia": "America/Sao_Paulo",
  "brazil|belo horizonte": "America/Sao_Paulo",
  "brazil|curitiba": "America/Sao_Paulo",
  "brazil|salvador": "America/Bahia",
  "brazil|recife": "America/Recife",
  "brazil|fortaleza": "America/Fortaleza",
  "brazil|manaus": "America/Manaus",

  // Mexico
  "mexico|mexico city": "America/Mexico_City",
  "mexico|guadalajara": "America/Mexico_City",
  "mexico|monterrey": "America/Monterrey",
  "mexico|cancun": "America/Cancun",
  "mexico|tijuana": "America/Tijuana",

  // Indonesia
  "indonesia|jakarta": "Asia/Jakarta",
  "indonesia|bandung": "Asia/Jakarta",
  "indonesia|surabaya": "Asia/Jakarta",
  "indonesia|bali": "Asia/Makassar",
  "indonesia|denpasar": "Asia/Makassar",
  "indonesia|makassar": "Asia/Makassar",
  "indonesia|jayapura": "Asia/Jayapura",

  // Russia
  "russia|moscow": "Europe/Moscow",
  "russia|saint petersburg": "Europe/Moscow",
  "russia|st petersburg": "Europe/Moscow",
  "russia|kazan": "Europe/Moscow",
  "russia|yekaterinburg": "Asia/Yekaterinburg",
  "russia|novosibirsk": "Asia/Novosibirsk",
  "russia|vladivostok": "Asia/Vladivostok",
};

const SINGLE_ZONE_COUNTRIES: Record<string, string> = {
  nigeria: "Africa/Lagos",
  ghana: "Africa/Accra",
  kenya: "Africa/Nairobi",
  "south africa": "Africa/Johannesburg",
  egypt: "Africa/Cairo",
  morocco: "Africa/Casablanca",
  tanzania: "Africa/Dar_es_Salaam",
  uganda: "Africa/Kampala",
  rwanda: "Africa/Kigali",
  senegal: "Africa/Dakar",
  cameroon: "Africa/Douala",
  "cote d ivoire": "Africa/Abidjan",
  ethiopia: "Africa/Addis_Ababa",
  "united kingdom": "Europe/London",
  ireland: "Europe/Dublin",
  france: "Europe/Paris",
  germany: "Europe/Berlin",
  netherlands: "Europe/Amsterdam",
  spain: "Europe/Madrid",
  italy: "Europe/Rome",
  portugal: "Europe/Lisbon",
  "united arab emirates": "Asia/Dubai",
  "saudi arabia": "Asia/Riyadh",
  india: "Asia/Kolkata",
  singapore: "Asia/Singapore",
  malaysia: "Asia/Kuala_Lumpur",
  philippines: "Asia/Manila",
  japan: "Asia/Tokyo",
  "south korea": "Asia/Seoul",
  china: "Asia/Shanghai",
  "new zealand": "Pacific/Auckland",
};

const MULTI_ZONE_COUNTRY_DEFAULTS: Record<string, string> = {
  "united states": "America/New_York",
  canada: "America/Toronto",
  australia: "Australia/Sydney",
  brazil: "America/Sao_Paulo",
  mexico: "America/Mexico_City",
  indonesia: "Asia/Jakarta",
  russia: "Europe/Moscow",
};

export function isValidIanaTimezone(tz: string): boolean {
  const trimmed = tz.trim();
  if (!trimmed) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: trimmed });
    return true;
  } catch {
    return false;
  }
}

export function resolveTimezoneFromLocation(params: {
  country?: string | null;
  city?: string | null;
  fallbackTimezone?: string | null;
}): string {
  const rawCountry = params.country ? normalizeKey(params.country) : "";
  const canonicalCountry = COUNTRY_ALIASES[rawCountry] ?? rawCountry;
  const normalizedCity = params.city ? normalizeKey(params.city) : "";

  if (canonicalCountry && normalizedCity) {
    const cityMatch =
      MULTI_ZONE_CITY_TIMEZONES[`${canonicalCountry}|${normalizedCity}`];
    if (cityMatch) {
      return cityMatch;
    }
  }

  if (canonicalCountry) {
    const countryMatch = SINGLE_ZONE_COUNTRIES[canonicalCountry];
    if (countryMatch) {
      return countryMatch;
    }
  }

  if (
    params.fallbackTimezone &&
    isValidIanaTimezone(params.fallbackTimezone)
  ) {
    return params.fallbackTimezone.trim();
  }

  if (canonicalCountry) {
    const multiZoneDefault = MULTI_ZONE_COUNTRY_DEFAULTS[canonicalCountry];
    if (multiZoneDefault) {
      return multiZoneDefault;
    }
  }

  return "UTC";
}
