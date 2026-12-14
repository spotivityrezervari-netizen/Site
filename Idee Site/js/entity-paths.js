/* Shared public URL rules for the browser and the static page generator.
 *
 * Every public page exists in three languages, each under its own prefix:
 *   ro: ""  (home) · ro/sporturi/ · ro/sporturi/fotbal/ · ro/targu-mures/ · ro/targu-mures/fotbal/
 *   hu: hu/ (home) · hu/sportok/  · hu/sportok/foci/    · hu/marosvasarhely/ · hu/marosvasarhely/foci/
 *   en: en/ (home) · en/sports/   · en/sports/football/ · en/targu-mures/ · en/targu-mures/football/
 * A sports base lives under its city (ro/targu-mures/baza-b/) and a court under
 * its base (ro/targu-mures/baza-b/teren-1/); a court without a base sits directly
 * under the city. Base and court slugs need the whole catalog to stay unique, so
 * the generator assigns them and publishes them in js/seo-route-index.js.
 */
(function(root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.SpotivityEntityPaths = api;
})(typeof window === 'object' ? window : globalThis, function() {
    'use strict';
    const idPattern = /^(?:[1-9]\d{0,18}|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i;
    function validId(value) {
        if (typeof value === 'number') return Number.isSafeInteger(value) && value > 0;
        return typeof value === 'string' && idPattern.test(value);
    }
    const normalizedId = value => validId(value) ? String(value).toLowerCase() : '';
    function simplify(value) {
        return String(value ?? '').normalize('NFKD').toLowerCase()
            .replace(/[̀-ͯ]/g, '')
            .replace(/ß/g, 'ss').replace(/æ/g, 'ae').replace(/œ/g, 'oe')
            .replace(/[đð]/g, 'd').replace(/ł/g, 'l')
            .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    }
    function slug(value, fallback = 'teren', maxLength = 96) {
        const length = Number.isInteger(maxLength) && maxLength > 0 && maxLength <= 96 ? maxLength : 96;
        return (simplify(value) || simplify(fallback) || 'teren').slice(0, length).replace(/-+$/g, '');
    }

    const LANGUAGES = Object.freeze(['ro', 'hu', 'en']);
    const validLanguage = value => LANGUAGES.includes(value) ? value : 'ro';
    // The list of every sport, translated: ro/sporturi/, hu/sportok/, en/sports/.
    const SECTIONS = Object.freeze({ ro: 'sporturi', hu: 'sportok', en: 'sports' });
    // Database sport value -> slug and visible name in each language.
    const SPORTS = Object.freeze({
        Fotbal: Object.freeze({ ro: 'fotbal', hu: 'foci', en: 'football', names: Object.freeze({ ro: 'Fotbal', hu: 'Foci', en: 'Football' }) }),
        Baschet: Object.freeze({ ro: 'baschet', hu: 'kosarlabda', en: 'basketball', names: Object.freeze({ ro: 'Baschet', hu: 'Kosárlabda', en: 'Basketball' }) }),
        Tenis: Object.freeze({ ro: 'tenis', hu: 'tenisz', en: 'tennis', names: Object.freeze({ ro: 'Tenis', hu: 'Tenisz', en: 'Tennis' }) }),
        Volei: Object.freeze({ ro: 'volei', hu: 'roplabda', en: 'volleyball', names: Object.freeze({ ro: 'Volei', hu: 'Röplabda', en: 'Volleyball' }) }),
        'Tenis Picior': Object.freeze({ ro: 'tenis-de-picior', hu: 'labtenisz', en: 'foot-tennis', names: Object.freeze({ ro: 'Tenis de picior', hu: 'Lábtenisz', en: 'Foot tennis' }) })
    });
    const SPORT_VALUES = Object.freeze(Object.keys(SPORTS));
    // Romanian city -> Hungarian/English name and approximate centre, used for
    // translated addresses and for "my location" (nearest city, computed only in
    // the browser). Unknown cities keep their own name in every language.
    const CITIES = Object.freeze({
        'targu-mures': { hu: 'Marosvásárhely', lat: 46.54, lon: 24.56 }, 'reghin': { hu: 'Szászrégen', lat: 46.78, lon: 24.71 },
        'cluj-napoca': { hu: 'Kolozsvár', lat: 46.77, lon: 23.59 }, 'oradea': { hu: 'Nagyvárad', lat: 47.07, lon: 21.93 },
        'sfantu-gheorghe': { hu: 'Sepsiszentgyörgy', lat: 45.86, lon: 25.79 }, 'miercurea-ciuc': { hu: 'Csíkszereda', lat: 46.36, lon: 25.80 },
        'odorheiu-secuiesc': { hu: 'Székelyudvarhely', lat: 46.30, lon: 25.30 }, 'gheorgheni': { hu: 'Gyergyószentmiklós', lat: 46.72, lon: 25.60 },
        'satu-mare': { hu: 'Szatmárnémeti', lat: 47.79, lon: 22.89 }, 'brasov': { hu: 'Brassó', lat: 45.65, lon: 25.61 },
        'sibiu': { hu: 'Nagyszeben', lat: 45.79, lon: 24.15 }, 'timisoara': { hu: 'Temesvár', lat: 45.75, lon: 21.23 },
        'arad': { hu: 'Arad', lat: 46.17, lon: 21.32 }, 'bistrita': { hu: 'Beszterce', lat: 47.13, lon: 24.50 },
        'sighisoara': { hu: 'Segesvár', lat: 46.22, lon: 24.79 }, 'tarnaveni': { hu: 'Dicsőszentmárton', lat: 46.33, lon: 24.28 },
        'ludus': { hu: 'Marosludas', lat: 46.48, lon: 24.10 }, 'sovata': { hu: 'Szováta', lat: 46.60, lon: 25.07 },
        'zalau': { hu: 'Zilah', lat: 47.19, lon: 23.06 }, 'baia-mare': { hu: 'Nagybánya', lat: 47.66, lon: 23.58 },
        'deva': { hu: 'Déva', lat: 45.88, lon: 22.90 }, 'alba-iulia': { hu: 'Gyulafehérvár', lat: 46.07, lon: 23.58 },
        'medias': { hu: 'Medgyes', lat: 46.16, lon: 24.35 }, 'turda': { hu: 'Torda', lat: 46.57, lon: 23.78 },
        'dej': { hu: 'Dés', lat: 47.14, lon: 23.88 }, 'campia-turzii': { hu: 'Aranyosgyéres', lat: 46.55, lon: 23.88 },
        'gherla': { hu: 'Szamosújvár', lat: 47.03, lon: 23.91 }, 'aiud': { hu: 'Nagyenyed', lat: 46.31, lon: 23.72 },
        'blaj': { hu: 'Balázsfalva', lat: 46.18, lon: 23.92 }, 'sebes': { hu: 'Szászsebes', lat: 45.96, lon: 23.57 },
        'cristuru-secuiesc': { hu: 'Székelykeresztúr', lat: 46.29, lon: 25.03 }, 'toplita': { hu: 'Maroshévíz', lat: 46.92, lon: 25.35 },
        'covasna': { hu: 'Kovászna', lat: 45.85, lon: 26.18 }, 'targu-secuiesc': { hu: 'Kézdivásárhely', lat: 46.00, lon: 26.14 },
        'carei': { hu: 'Nagykároly', lat: 47.69, lon: 22.47 }, 'hunedoara': { hu: 'Vajdahunyad', lat: 45.75, lon: 22.90 },
        'fagaras': { hu: 'Fogaras', lat: 45.84, lon: 24.97 }, 'iernut': { hu: 'Radnót', lat: 46.45, lon: 24.23 },
        'sangeorgiu-de-padure': { hu: 'Erdőszentgyörgy', lat: 46.43, lon: 24.84 }, 'miercurea-nirajului': { hu: 'Nyárádszereda', lat: 46.53, lon: 24.80 },
        'suceava': { hu: 'Szucsáva', lat: 47.65, lon: 26.26 }, 'bucuresti': { hu: 'Bukarest', en: 'Bucharest', lat: 44.43, lon: 26.10 },
        'iasi': { hu: 'Jászvásár', lat: 47.16, lon: 27.59 }, 'constanta': { hu: 'Konstanca', lat: 44.18, lon: 28.63 },
        'craiova': { lat: 44.32, lon: 23.80 }, 'ploiesti': { lat: 44.94, lon: 26.02 }, 'galati': { hu: 'Galac', lat: 45.44, lon: 28.05 },
        'bacau': { hu: 'Bákó', lat: 46.57, lon: 26.91 }, 'piatra-neamt': { hu: 'Karácsonykő', lat: 46.93, lon: 26.37 },
        'pitesti': { lat: 44.86, lon: 24.87 }, 'braila': { lat: 45.27, lon: 27.96 }, 'buzau': { lat: 45.15, lon: 26.82 },
        'botosani': { lat: 47.75, lon: 26.67 }, 'ramnicu-valcea': { lat: 45.10, lon: 24.37 }, 'targu-jiu': { lat: 45.04, lon: 23.27 },
        'drobeta-turnu-severin': { hu: 'Szörényvár', lat: 44.63, lon: 22.66 }, 'focsani': { lat: 45.70, lon: 27.18 },
        'resita': { hu: 'Resicabánya', lat: 45.30, lon: 21.89 }, 'targoviste': { lat: 44.93, lon: 25.46 }, 'vaslui': { lat: 46.64, lon: 27.73 },
        'tulcea': { lat: 45.18, lon: 28.80 }, 'slatina': { lat: 44.43, lon: 24.37 }, 'calarasi': { lat: 44.20, lon: 27.33 },
        'giurgiu': { lat: 43.90, lon: 25.97 }, 'alexandria': { lat: 43.97, lon: 25.33 }, 'slobozia': { lat: 44.56, lon: 27.36 }
    });
    // Path segments that a city, base or court can never take, in any language.
    const RESERVED = new Set(['sporturi', 'sportok', 'sports', 'blog', 'povestea-noastra', 'rolunk', 'our-story',
        'rezervare', 'terenuri', 'teren', 'baze-sportive', 'assets', 'css', 'js', 'ro', 'hu', 'en', 'app']);
    const SPORT_SLUGS = new Set(SPORT_VALUES.flatMap(sport => LANGUAGES.map(language => SPORTS[sport][language])));

    // Database sport value ("Fotbal", "Tenis de picior", "Tenis Picior") -> key of SPORTS.
    function sportKey(value) {
        const aliases = { fotbal: 'Fotbal', baschet: 'Baschet', tenis: 'Tenis', volei: 'Volei',
            'tenis-picior': 'Tenis Picior', 'tenis-de-picior': 'Tenis Picior' };
        const key = simplify(value);
        return Object.hasOwn(aliases, key) ? aliases[key] : '';
    }
    function sportSlug(value, language = 'ro') {
        const key = sportKey(value);
        return key ? SPORTS[key][validLanguage(language)] : '';
    }
    function sportName(value, language = 'ro') {
        const key = sportKey(value);
        return key ? SPORTS[key].names[validLanguage(language)] : '';
    }
    // A translated slug back to the database sport value, e.g. ("foci", "hu") -> "Fotbal".
    function sportFromSlug(value, language = 'ro') {
        const lang = validLanguage(language);
        return SPORT_VALUES.find(sport => SPORTS[sport][lang] === value) || '';
    }
    const cleanCity = value => String(value ?? '').trim().replace(/\.+$/, '');
    const cityKey = value => simplify(cleanCity(value)).slice(0, 40).replace(/-+$/g, '');
    function cityName(value, language = 'ro') {
        const city = cleanCity(value), known = CITIES[cityKey(city)];
        if (!city) return '';
        const lang = validLanguage(language);
        return lang !== 'ro' && known?.[lang] ? known[lang] : city;
    }
    function citySlug(value, language = 'ro') {
        const result = simplify(cityName(value, language)).slice(0, 40).replace(/-+$/g, '');
        if (!result) return '';
        return RESERVED.has(result) || SPORT_SLUGS.has(result) ? `${result}-${{ ro: 'oras', hu: 'varos', en: 'city' }[validLanguage(language)]}` : result;
    }
    function cityCoordinates(value) {
        const known = CITIES[cityKey(value)];
        return known && Number.isFinite(known.lat) ? { lat: known.lat, lon: known.lon } : null;
    }
    // Base and court slugs: never a reserved word or a sport, in any language.
    function entitySlug(name, kind) {
        const prefix = kind === 'base' ? 'baza' : 'teren';
        const value = slug(name, prefix, 60);
        // Bases and courts sit under a city, beside its sport pages (ro/<oras>/fotbal/):
        // only a sport name in any language, or a bare number, needs the prefix.
        return SPORT_SLUGS.has(value) || /^\d+$/.test(value) ? `${prefix}-${value}`.slice(0, 60).replace(/-+$/g, '') : value;
    }
    const prefix = language => `${validLanguage(language)}/`;
    const homePath = language => validLanguage(language) === 'ro' ? '' : prefix(language);
    const sportsPath = language => `${prefix(language)}${SECTIONS[validLanguage(language)]}/`;
    function sportPath(sport, language = 'ro') {
        const part = sportSlug(sport, language);
        return part ? `${sportsPath(language)}${part}/` : '';
    }
    function cityPath(city, language = 'ro') {
        const part = citySlug(city, language);
        return part ? `${prefix(language)}${part}/` : '';
    }
    function citySportPath(sport, city, language = 'ro') {
        const sportPart = sportSlug(sport, language), cityPart = cityPath(city, language);
        return sportPart && cityPart ? `${cityPart}${sportPart}/` : '';
    }
    // The language of a site-relative path ("" and anything outside hu/ and en/ is Romanian).
    function languageOf(relative) {
        const first = String(relative ?? '').split('/')[0];
        return first === 'hu' || first === 'en' ? first : 'ro';
    }
    return Object.freeze({ validId, normalizedId, slug, LANGUAGES, SECTIONS, SPORT_VALUES, sportKey, sportSlug, sportName, sportFromSlug,
        cityName, citySlug, cityCoordinates, entitySlug, homePath, sportsPath, sportPath, cityPath, citySportPath, languageOf });
});
