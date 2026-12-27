// Visible text of the generated public pages, in Romanian, Hungarian and English.
// Everything here is shown on the page; structured data repeats only this text.
// A native speaker may edit the wording freely: keep the function signatures.
//
// Hungarian note: city names are never inflected (no -ban/-ben/-on endings), so
// every template stays grammatical for any city: "Focipályák – Marosvásárhely".

const format = {
  ro: new Intl.NumberFormat('ro-RO'),
  hu: new Intl.NumberFormat('hu-HU'),
  en: new Intl.NumberFormat('en-GB')
};
const list = (items, language) => {
  if (items.length < 2) return items.join('');
  const last = items[items.length - 1], rest = items.slice(0, -1).join(', ');
  return `${rest} ${{ ro: 'și', hu: 'és', en: 'and' }[language]} ${last}`;
};
const priceRange = (prices, language) => {
  const min = Math.min(...prices), max = Math.max(...prices), money = value => format[language].format(value);
  if (language === 'hu') return min === max ? `${money(min)} lej/óra` : `${money(min)}–${money(max)} lej/óra`;
  if (language === 'en') return min === max ? `RON ${money(min)} per hour` : `RON ${money(min)}–${money(max)} per hour`;
  return min === max ? `${money(min)} lei pe oră` : `între ${money(min)} și ${money(max)} lei pe oră`;
};

// Court nouns per sport: [singular, plural].
const NOUNS = {
  ro: { Fotbal: ['teren de fotbal', 'terenuri de fotbal'], Baschet: ['teren de baschet', 'terenuri de baschet'], Tenis: ['teren de tenis', 'terenuri de tenis'], Volei: ['teren de volei', 'terenuri de volei'], 'Tenis Picior': ['teren de tenis de picior', 'terenuri de tenis de picior'] },
  hu: { Fotbal: ['focipálya', 'focipályák'], Baschet: ['kosárlabdapálya', 'kosárlabdapályák'], Tenis: ['teniszpálya', 'teniszpályák'], Volei: ['röplabdapálya', 'röplabdapályák'], 'Tenis Picior': ['lábteniszpálya', 'lábteniszpályák'] },
  en: { Fotbal: ['football pitch', 'football pitches'], Baschet: ['basketball court', 'basketball courts'], Tenis: ['tennis court', 'tennis courts'], Volei: ['volleyball court', 'volleyball courts'], 'Tenis Picior': ['foot tennis court', 'foot tennis courts'] }
};
// Plain sport names inside sentences: "fotbal (2) și tenis (2)".
const SPORT_WORDS = {
  ro: { Fotbal: 'fotbal', Baschet: 'baschet', Tenis: 'tenis', Volei: 'volei', 'Tenis Picior': 'tenis de picior' },
  hu: { Fotbal: 'foci', Baschet: 'kosárlabda', Tenis: 'tenisz', Volei: 'röplabda', 'Tenis Picior': 'lábtenisz' },
  en: { Fotbal: 'football', Baschet: 'basketball', Tenis: 'tennis', Volei: 'volleyball', 'Tenis Picior': 'foot tennis' }
};
// Hungarian accusative of "...pálya": "focipályát".
const accusative = value => value.replace(/a$/, 'át');
const capital = value => value.charAt(0).toLocaleUpperCase() + value.slice(1);
export const noun = (sport, language, count = 2) => NOUNS[language][sport][count === 1 ? 0 : 1];
// "2 terenuri de fotbal" / "2 focipálya" (Hungarian keeps the singular after a number) / "2 football pitches".
export function counted(sport, language, count) {
  if (language === 'hu') return `${count} ${NOUNS.hu[sport][0]}`;
  if (language === 'ro') return count === 1 ? `un ${NOUNS.ro[sport][0]}` : `${count} ${NOUNS.ro[sport][1]}`;
  return count === 1 ? `one ${NOUNS.en[sport][0]}` : `${count} ${NOUNS.en[sport][1]}`;
}
const courtsCount = (language, count) => language === 'hu' ? `${count} pálya` : language === 'en' ? (count === 1 ? 'one court' : `${count} courts`) : (count === 1 ? 'un teren' : `${count} terenuri`);

export const LOCALES = { ro: 'ro_RO', hu: 'hu_HU', en: 'en_GB' };

// Short interface words of the generated pages.
// Readable dates for visitors. Own month names: the output must not depend on the ICU of the build machine.
const MONTHS = {
    ro: ['ianuarie', 'februarie', 'martie', 'aprilie', 'mai', 'iunie', 'iulie', 'august', 'septembrie', 'octombrie', 'noiembrie', 'decembrie'],
    hu: ['január', 'február', 'március', 'április', 'május', 'június', 'július', 'augusztus', 'szeptember', 'október', 'november', 'december'],
    en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
};
const longDate = (iso, language) => {
    const [year, month, day] = iso.split('-').map(Number), name = MONTHS[language][month - 1];
    return language === 'hu' ? `${year}. ${name} ${day}.` : `${day} ${name} ${year}`;
};

export const UI = {
  ro: {
    home: 'Acasă', sports: 'Sporturi', allCities: 'Toate orașele', city: 'Orașul', nearMe: 'Locația mea',
    dateTime: 'Alege data și ora', reserve: 'Verifică programul și rezervă', perHour: 'lei/oră',
    seeBase: 'Vezi programul bazei', courtsAt: name => `Terenuri la ${name}`, facilities: 'Facilități', gallery: 'Fotografii',
    noCourts: 'Momentan nu sunt terenuri publicate.', priceNote: date => `Catalog public actualizat la ${longDate(date, 'ro')}. Tariful și disponibilitatea se verifică în formularul de rezervare.`,
    noscript: 'Activează JavaScript pentru programul actualizat și rezervarea unui teren.', breadcrumb: 'Navigare', related: 'Pagini apropiate',
    otherSports: 'Alte sporturi', byCity: sport => `${capital(noun(sport, 'ro'))} pe orașe`, inOtherCities: sport => `${capital(noun(sport, 'ro'))} în alte orașe`,
    sportsInCity: city => `Sporturi în ${city}`, basesInCity: city => `Baze sportive în ${city}`, faq: 'Întrebări frecvente',
    allOf: sport => `Toate ${noun(sport, 'ro').replace(/^terenuri/, 'terenurile')}`, courtCard: (court, sport, place) => `Rezervă ${court}, ${noun(sport, 'ro', 1)}, ${place}`,
    photoAlt: (court, sport, place) => `${capital(noun(sport, 'ro', 1))} ${court}, ${place}`, galleryAlt: (base, index) => `${base} – fotografia ${index}`,
    facilitiesAt: name => `Facilități la ${name}`, otherCourtsAt: name => `Alte terenuri la ${name}`,
    coverAlt: base => `${base} – baza sportivă`, sportsBase: 'Bază sportivă', standalone: 'Teren independent', price: 'Tarif publicat',
    citiesList: 'Orașe cu terenuri', allSportsCta: 'Vezi toate sporturile', moved: 'Pagina s-a mutat', movedText: 'Adresa acestei pagini a fost actualizată.',
    movedLink: 'Continuă către pagina actuală', movedHome: 'Pagina principală Spotivity', movedTitle: 'Adresă actualizată | Spotivity',
    language: 'Limba', blog: 'Ghiduri', readMore: 'Citește ghidul', published: 'Publicat'
  },
  hu: {
    home: 'Főoldal', sports: 'Sportok', allCities: 'Minden város', city: 'Város', nearMe: 'Saját helyzetem',
    dateTime: 'Dátum és időpont', reserve: 'Időpontok és foglalás', perHour: 'lej/óra',
    seeBase: 'A sportközpont időpontjai', courtsAt: name => `Pályák – ${name}`, facilities: 'Szolgáltatások', gallery: 'Fotók',
    noCourts: 'Jelenleg nincs közzétett pálya.', priceNote: date => `A nyilvános katalógus frissítve: ${longDate(date, 'hu')}. Az árat és a szabad időpontokat a foglalási űrlap ellenőrzi.`,
    noscript: 'A friss időpontokhoz és a foglaláshoz kapcsold be a JavaScriptet.', breadcrumb: 'Navigáció', related: 'Kapcsolódó oldalak',
    otherSports: 'További sportok', byCity: sport => `${capital(noun(sport, 'hu'))} városok szerint`, inOtherCities: sport => `${capital(noun(sport, 'hu'))} más városokban`,
    sportsInCity: city => `Sportok – ${city}`, basesInCity: city => `Sportközpontok – ${city}`, faq: 'Gyakori kérdések',
    facilitiesAt: name => `Szolgáltatások – ${name}`, otherCourtsAt: name => `További pályák – ${name}`,
    allOf: sport => `Az összes ${noun(sport, 'hu')}`, courtCard: (court, sport, place) => `${court} foglalása, ${noun(sport, 'hu', 1)}, ${place}`,
    photoAlt: (court, sport, place) => `${court} ${noun(sport, 'hu', 1)}, ${place}`, galleryAlt: (base, index) => `${base} – ${index}. fotó`,
    coverAlt: base => `${base} sportközpont`, sportsBase: 'Sportközpont', standalone: 'Önálló pálya', price: 'Óradíj',
    citiesList: 'Városok pályákkal', allSportsCta: 'Az összes sport', moved: 'Az oldal elköltözött', movedText: 'Az oldal címe megváltozott.',
    movedLink: 'Tovább az új oldalra', movedHome: 'Spotivity főoldal', movedTitle: 'Új cím | Spotivity',
    language: 'Nyelv', blog: 'Útmutatók', readMore: 'Elolvasom', published: 'Megjelent'
  },
  en: {
    home: 'Home', sports: 'Sports', allCities: 'All cities', city: 'City', nearMe: 'Near me',
    dateTime: 'Choose date and time', reserve: 'Check times and book', perHour: 'RON/hour',
    seeBase: 'See the centre’s schedule', courtsAt: name => `Courts at ${name}`, facilities: 'Facilities', gallery: 'Photos',
    noCourts: 'No courts have been published yet.', priceNote: date => `Public catalogue updated on ${longDate(date, 'en')}. Prices and availability are checked in the booking form.`,
    noscript: 'Turn on JavaScript to see the live schedule and book a court.', breadcrumb: 'Breadcrumb', related: 'Related pages',
    otherSports: 'Other sports', byCity: sport => `${capital(noun(sport, 'en'))} by city`, inOtherCities: sport => `${capital(noun(sport, 'en'))} in other cities`,
    sportsInCity: city => `Sports in ${city}`, basesInCity: city => `Sports centres in ${city}`, faq: 'Frequently asked questions',
    facilitiesAt: name => `Facilities at ${name}`, otherCourtsAt: name => `Other courts at ${name}`,
    allOf: sport => `All ${noun(sport, 'en')}`, courtCard: (court, sport, place) => `Book ${court}, ${noun(sport, 'en', 1)}, ${place}`,
    photoAlt: (court, sport, place) => `${capital(noun(sport, 'en', 1))} ${court}, ${place}`, galleryAlt: (base, index) => `${base} – photo ${index}`,
    coverAlt: base => `${base} sports centre`, sportsBase: 'Sports centre', standalone: 'Independent court', price: 'Published price',
    citiesList: 'Cities with courts', allSportsCta: 'See all sports', moved: 'This page has moved', movedText: 'The address of this page has changed.',
    movedLink: 'Continue to the current page', movedHome: 'Spotivity home page', movedTitle: 'Address updated | Spotivity',
    language: 'Language', blog: 'Guides', readMore: 'Read the guide', published: 'Published'
  }
};

// Facilities a sports base can list (database values in migration 058).
export const FACILITIES = {
  vestiare: { ro: 'Vestiare', hu: 'Öltözők', en: 'Changing rooms' },
  dusuri: { ro: 'Dușuri', hu: 'Zuhanyzók', en: 'Showers' },
  toalete: { ro: 'Toalete', hu: 'Mosdók', en: 'Toilets' },
  parcare: { ro: 'Parcare', hu: 'Parkoló', en: 'Parking' },
  nocturna: { ro: 'Nocturnă', hu: 'Villanyvilágítás', en: 'Floodlights' },
  acoperit: { ro: 'Teren acoperit', hu: 'Fedett pálya', en: 'Indoor court' },
  echipament: { ro: 'Închiriere echipament', hu: 'Felszereléskölcsönzés', en: 'Equipment rental' },
  bar: { ro: 'Bar / cafenea', hu: 'Büfé / kávézó', en: 'Café / bar' },
  wifi: { ro: 'Wi-Fi', hu: 'Wi-Fi', en: 'Wi-Fi' },
  tribuna: { ro: 'Tribună', hu: 'Lelátó', en: 'Spectator seating' },
  accesibil: { ro: 'Acces pentru persoane cu dizabilități', hu: 'Akadálymentes bejutás', en: 'Step-free access' },
  card: { ro: 'Plată cu cardul', hu: 'Kártyás fizetés', en: 'Card payment' }
};

// Home pages of the generated languages (the Romanian home is index.html itself).
export const HOME = {
  ro: { title: 'Spotivity — Terenuri și baze sportive, rezervare online', description: 'Găsește terenuri și baze sportive de fotbal, tenis, volei, baschet și tenis de picior. Alege orașul, vezi programul și rezervă online pe Spotivity.' },
  hu: { title: 'Spotivity — Sportpályák és sportközpontok online', description: 'Foci-, kosárlabda-, tenisz-, röplabda- és lábteniszpályák és sportközpontok. Válassz várost, nézd meg a szabad időpontokat, és foglalj online.' },
  en: { title: 'Spotivity — Sports courts and centres, book online', description: 'Football, basketball, tennis, volleyball and foot tennis courts and sports centres. Choose your city, check the schedule and book online.' }
};

// The general booking rules, true for every court (hourly slots, published
// price, cancellation until the slot starts, late cancellation under 60 minutes).
function bookingFaq(language, subject) {
  if (language === 'hu') return [
    { question: `Hogyan foglalhatok ${subject} a Spotivityn?`, answer: 'Válassz pályát a listából, jelöld ki a dátumot és egy vagy több egymást követő szabad órát, majd erősítsd meg a foglalást. A visszaigazolást e-mailben kapod meg.' },
    { question: 'Mennyibe kerül egy óra?', answer: 'Minden pályának saját óradíja van, amelyet az üzemeltető állít be. Az ár a pálya kártyáján és a foglalási űrlapon is látszik, a végösszeget pedig a megerősítés előtt kiszámoljuk.' },
    { question: 'Lemondhatom a foglalást?', answer: 'Igen, a fiókod foglalási előzményeiben, a lefoglalt óra kezdetéig. A kezdés előtti 60 percen belüli lemondás késői lemondásnak számít.' }
  ];
  if (language === 'en') return [
    { question: `How do I book ${subject} on Spotivity?`, answer: 'Pick a court from the list, choose the date and one or more consecutive free hours, then confirm the booking. You receive the confirmation by email.' },
    { question: 'How much does an hour cost?', answer: 'Each court has its own hourly price, set by its manager and shown on the court card and in the booking form. The total is calculated before you confirm.' },
    { question: 'Can I cancel a booking?', answer: 'Yes, from the booking history in your account, until the booked hour starts. A cancellation made less than 60 minutes before the start counts as a late cancellation.' }
  ];
  return [
    { question: `Cum rezerv ${subject} pe Spotivity?`, answer: 'Alege un teren din listă, selectează data și una sau mai multe ore libere consecutive, apoi confirmă rezervarea. Confirmarea o primești pe email.' },
    { question: 'Cât costă o oră?', answer: 'Fiecare teren are un tarif pe oră stabilit de administrator și afișat pe card și în formularul de rezervare. Totalul se calculează înainte să confirmi.' },
    { question: 'Pot anula o rezervare?', answer: 'Da, din istoricul rezervărilor din contul tău, până la începutul orei rezervate. O anulare făcută cu mai puțin de 60 de minute înainte este înregistrată ca anulare târzie.' }
  ];
}
const SPORT_EXTRA = {
  ro: {
    Fotbal: { question: 'Pot primi și o minge la terenul de fotbal?', answer: 'La unele terenuri administratorul oferă opțiunea de minge. Dacă este disponibilă, o vezi în formularul de rezervare, împreună cu costul suplimentar.' },
    Baschet: { question: 'Pot rezerva mai multe ore la rând pentru baschet?', answer: 'Da. În formular poți selecta mai multe ore libere consecutive, iar ele sunt rezervate împreună, ca o singură rezervare.' },
    Tenis: { question: 'Cât durează o rezervare pentru tenis?', answer: 'Rezervările se fac pe ore întregi: o oră care începe la 10:00 se termină la 11:00. Pentru un meci mai lung alegi mai multe ore consecutive.' },
    Volei: { question: 'Pot vorbi cu administratorul terenului de volei?', answer: 'Da. Din contul tău poți trimite mesaje administratorilor terenului în secțiunea de chat, de exemplu pentru detalii despre echipament sau acces.' },
    'Tenis Picior': { question: 'Ce este tenisul de picior?', answer: 'Tenisul de picior este un joc cu mingea peste fileu, în care mingea se lovește cu piciorul sau cu capul, ca la fotbal, pe un teren asemănător celui de tenis.' }
  },
  hu: {
    Fotbal: { question: 'Kaphatok labdát is a focipályán?', answer: 'Egyes pályákon az üzemeltető labdát is biztosít. Ha elérhető, a foglalási űrlapon látod, a felárral együtt.' },
    Baschet: { question: 'Foglalhatok több órát egymás után kosárlabdára?', answer: 'Igen. Az űrlapon több egymást követő szabad órát is kijelölhetsz, ezeket egyetlen foglalásként rögzítjük.' },
    Tenis: { question: 'Mennyi ideig tart egy teniszfoglalás?', answer: 'A foglalás egész órákra szól: a 10:00-kor kezdődő óra 11:00-kor ér véget. Hosszabb meccshez több egymást követő órát választhatsz.' },
    Volei: { question: 'Írhatok a röplabdapálya üzemeltetőjének?', answer: 'Igen. A fiókodból a chat részben üzenhetsz a pálya üzemeltetőinek, például a felszerelésről vagy a bejutásról.' },
    'Tenis Picior': { question: 'Mi az a lábtenisz?', answer: 'A lábtenisz háló fölötti labdajáték, amelyben a labdát lábbal vagy fejjel kell megütni, mint a fociban, a teniszpályához hasonló pályán.' }
  },
  en: {
    Fotbal: { question: 'Can I get a ball at the football pitch?', answer: 'Some managers offer a ball. When it is available you see it in the booking form, together with the extra cost.' },
    Baschet: { question: 'Can I book several hours in a row for basketball?', answer: 'Yes. In the form you can select several consecutive free hours, and they are booked together as one booking.' },
    Tenis: { question: 'How long is a tennis booking?', answer: 'Bookings are made by the hour: an hour starting at 10:00 ends at 11:00. For a longer match, choose several consecutive hours.' },
    Volei: { question: 'Can I message the manager of the volleyball court?', answer: 'Yes. From your account you can send messages to the court’s managers in the chat section, for example about equipment or access.' },
    'Tenis Picior': { question: 'What is foot tennis?', answer: 'Foot tennis is a ball game played over a net in which the ball is struck with the foot or head, as in football, on a court similar to a tennis court.' }
  }
};
const SPORT_INTRO = {
  ro: {
    Fotbal: 'Găsește terenuri de fotbal pentru meciurile cu prietenii. Compară terenurile și orașele, apoi verifică programul și alege ora potrivită pentru echipa ta.',
    Baschet: 'Descoperă terenuri de baschet pentru antrenamente și meciuri între prieteni. Alege terenul din orașul tău și verifică intervalele de rezervare în formular.',
    Tenis: 'Caută terenuri de tenis pentru partide de simplu, dublu sau antrenamente. Vezi terenurile și tarifele publicate, apoi selectează data și ora în formularul de rezervare.',
    Volei: 'Alege un teren de volei pentru următorul joc cu echipa. Consultă terenurile pe orașe și verifică programul de rezervare înainte de a stabili întâlnirea.',
    'Tenis Picior': 'Găsește terenuri de tenis de picior pentru jocuri cu prietenii și antrenamente. Alege locația potrivită și consultă intervalele din formularul de rezervare.'
  },
  hu: {
    Fotbal: 'Találj focipályát a baráti meccsekhez. Hasonlítsd össze a pályákat és a városokat, nézd meg a szabad időpontokat, és válaszd ki a csapatodnak megfelelő órát.',
    Baschet: 'Fedezz fel kosárlabdapályákat edzéshez és baráti meccsekhez. Válassz pályát a városodban, és nézd meg a szabad időpontokat a foglalási űrlapon.',
    Tenis: 'Keress teniszpályát egyéni vagy páros játékhoz, illetve edzéshez. Nézd meg a pályákat és az óradíjakat, majd válaszd ki a dátumot és az időpontot.',
    Volei: 'Válassz röplabdapályát a csapat következő játékához. Nézd meg a pályákat városok szerint, és ellenőrizd a szabad időpontokat, mielőtt megbeszélitek a találkozót.',
    'Tenis Picior': 'Találj lábteniszpályát baráti játékhoz és edzéshez. Válaszd ki a megfelelő helyszínt, és nézd meg a szabad időpontokat a foglalási űrlapon.'
  },
  en: {
    Fotbal: 'Find football pitches for games with your friends. Compare pitches and cities, check the schedule and pick the right time for your team.',
    Baschet: 'Discover basketball courts for training and pick-up games. Choose a court in your city and check the free slots in the booking form.',
    Tenis: 'Find tennis courts for singles, doubles or practice. See the courts and their published prices, then choose the date and time in the booking form.',
    Volei: 'Choose a volleyball court for your team’s next game. Browse the courts by city and check the schedule before you set the meeting.',
    'Tenis Picior': 'Find foot tennis courts for games with friends and training. Choose the right place and check the free slots in the booking form.'
  }
};

export function sportPage(sport, language) {
  const plural = noun(sport, language), singular = noun(sport, language, 1);
  const title = { ro: `${capital(plural)} – Rezervări online | Spotivity`, hu: `${capital(plural)} – online foglalás | Spotivity`, en: `${capital(plural)} – book online | Spotivity` }[language];
  const description = {
    ro: `Descoperă ${plural} pe Spotivity. Compară locațiile și tarifele publicate, verifică programul și rezervă online un teren.`,
    hu: `${capital(plural)} a Spotivityn. Hasonlítsd össze a helyszíneket és az óradíjakat, nézd meg a szabad időpontokat, és foglalj online.`,
    en: `Discover ${plural} on Spotivity. Compare places and published prices, check the schedule and book a court online.`
  }[language];
  const subject = { ro: `un ${singular}`, hu: accusative(singular), en: `a ${singular}` }[language];
  return { title, description, heading: capital(plural), intro: SPORT_INTRO[language][sport],
    faq: [...bookingFaq(language, subject), SPORT_EXTRA[language][sport]] };
}

export function sportsPage(language, { total, cities }) {
  const cityText = cities.length ? list(cities, language) : '';
  return {
    ro: { title: 'Terenuri de sport – Rezervări online | Spotivity', heading: 'Terenuri de sport – rezervă online', eyebrow: 'Toate sporturile · Toate orașele',
      description: 'Toate terenurile de sport de pe Spotivity: fotbal, baschet, tenis, volei și tenis de picior, pe orașe. Compară tarifele, verifică programul și rezervă online.',
      intro: `Pe Spotivity găsești ${courtsCount('ro', total)} de fotbal, baschet, tenis, volei și tenis de picior${cityText ? ` în ${cityText}` : ''}. Alege sportul și orașul, verifică programul și rezervă online ora potrivită.`},
    hu: { title: 'Sportpályák – online foglalás | Spotivity', heading: 'Sportpályák – foglalj online', eyebrow: 'Minden sport · Minden város',
      description: 'A Spotivity összes sportpályája: foci, kosárlabda, tenisz, röplabda és lábtenisz, városok szerint. Hasonlítsd össze az árakat, és foglalj online.',
      intro: `A Spotivityn ${courtsCount('hu', total)} közül választhatsz: foci, kosárlabda, tenisz, röplabda és lábtenisz${cityText ? ` (${cityText})` : ''}. Válassz sportot és várost, nézd meg a szabad időpontokat, és foglalj online.` },
    en: { title: 'Sports courts – book online | Spotivity', heading: 'Sports courts – book online', eyebrow: 'All sports · All cities',
      description: 'Every sports court on Spotivity: football, basketball, tennis, volleyball and foot tennis, by city. Compare prices, check the schedule and book online.',
      intro: `Spotivity lists ${courtsCount('en', total)} for football, basketball, tennis, volleyball and foot tennis${cityText ? ` in ${cityText}` : ''}. Choose a sport and a city, check the schedule and book the right time online.` }
  }[language];
}

export function cityPage(language, { city, sports, bases, total, prices }) {
  const sportText = list(sports.map(({ sport, count }) => `${SPORT_WORDS[language][sport]} (${count})`), language);
  const baseText = list(bases, language);
  const copy = {
    ro: { title: `Terenuri de sport în ${city} – Rezervări online | Spotivity`, heading: `Terenuri de sport în ${city}`,
      description: `Terenuri de sport în ${city} pe Spotivity: ${courtsCount('ro', total)}${bases.length ? `, la ${baseText}` : ''}. Verifică programul și rezervă online.`,
      intro: `În ${city} găsești pe Spotivity ${courtsCount('ro', total)} pentru ${sportText}.${prices.length ? ` Tarifele publicate sunt ${priceRange(prices, 'ro')}.` : ''} Alege sportul, verifică programul și rezervă online.`,
      faq: [
        { question: `Ce sporturi pot juca în ${city}?`, answer: `Pe Spotivity găsești în ${city} terenuri pentru ${sportText}.` },
        ...(bases.length ? [{ question: `Ce baze sportive sunt în ${city}?`, answer: `În ${city} sunt publicate pe Spotivity: ${baseText}.` }] : []),
        ...(prices.length ? [{ question: `Cât costă un teren de sport în ${city}?`, answer: `Tarifele publicate în ${city} sunt ${priceRange(prices, 'ro')}. Prețul exact îl vezi în formularul de rezervare, înainte să confirmi.` }] : []),
        bookingFaq('ro', 'un teren')[2]
      ] },
    hu: { title: `Sportpályák – ${city} | Online foglalás | Spotivity`, heading: `Sportpályák – ${city}`,
      description: `${city}: ${courtsCount('hu', total)} a Spotivityn${bases.length ? ` (${baseText})` : ''}. Nézd meg a szabad időpontokat, és foglalj online.`,
      intro: `${city}: ${courtsCount('hu', total)} a Spotivityn – ${sportText}.${prices.length ? ` Óradíjak: ${priceRange(prices, 'hu')}.` : ''} Válassz sportot, nézd meg a szabad időpontokat, és foglalj online.`,
      faq: [
        { question: `Milyen sportokat játszhatok itt: ${city}?`, answer: `A Spotivityn itt ezek a pályák érhetők el: ${sportText}.` },
        ...(bases.length ? [{ question: `Milyen sportközpontok vannak itt: ${city}?`, answer: `A Spotivityn közzétett sportközpontok: ${baseText}.` }] : []),
        ...(prices.length ? [{ question: `Mennyibe kerül egy sportpálya itt: ${city}?`, answer: `A közzétett óradíjak: ${priceRange(prices, 'hu')}. A pontos árat a foglalási űrlapon látod, a megerősítés előtt.` }] : []),
        bookingFaq('hu', 'pályát')[2]
      ] },
    en: { title: `Sports courts in ${city} – book online | Spotivity`, heading: `Sports courts in ${city}`,
      description: `Sports courts in ${city} on Spotivity: ${courtsCount('en', total)}${bases.length ? ` at ${baseText}` : ''}. Check the schedule and book online.`,
      intro: `In ${city}, Spotivity lists ${courtsCount('en', total)} for ${sportText}.${prices.length ? ` Published prices are ${priceRange(prices, 'en')}.` : ''} Choose a sport, check the schedule and book online.`,
      faq: [
        { question: `Which sports can I play in ${city}?`, answer: `On Spotivity you can book courts in ${city} for ${sportText}.` },
        ...(bases.length ? [{ question: `Which sports centres are in ${city}?`, answer: `The sports centres published on Spotivity in ${city} are ${baseText}.` }] : []),
        ...(prices.length ? [{ question: `How much does a court cost in ${city}?`, answer: `Published prices in ${city} are ${priceRange(prices, 'en')}. You see the exact price in the booking form before you confirm.` }] : []),
        bookingFaq('en', 'a court')[2]
      ] }
  };
  return copy[language];
}

export function citySportPage(sport, language, { city, count, bases, prices, otherSports }) {
  const plural = noun(sport, language), singular = noun(sport, language, 1), baseText = list(bases, language);
  const copy = {
    ro: { title: `${capital(plural)} în ${city} – Rezervări online | Spotivity`, heading: `${capital(plural)} în ${city}`,
      description: `${capital(plural)} în ${city}: ${count === 1 ? 'terenul publicat' : `cele ${count} terenuri publicate`}${bases.length ? ` la ${baseText}` : ''}. Vezi tarifele, verifică programul și rezervă online pe Spotivity.`,
      intro: `În ${city} găsești ${counted(sport, 'ro', count)} pe Spotivity${bases.length ? `, la ${baseText}` : ''}.${prices.length ? ` Tariful publicat este ${priceRange(prices, 'ro')}.` : ''} Alege terenul, verifică programul și rezervă online ora potrivită.`,
      faq: [
        { question: `Câte ${plural} sunt în ${city} pe Spotivity?`, answer: `În ${city} ${count === 1 ? 'este publicat' : 'sunt publicate'} ${counted(sport, 'ro', count)}${bases.length ? `, la ${baseText}` : ''}.` },
        ...(prices.length ? [{ question: `Cât costă un ${singular} în ${city}?`, answer: `Tariful publicat este ${priceRange(prices, 'ro')}. Prețul exact îl vezi în formularul de rezervare, înainte să confirmi.` }] : []),
        { question: `Cum rezerv un ${singular} în ${city}?`, answer: 'Alege terenul din listă, selectează data și una sau mai multe ore libere consecutive, apoi confirmă rezervarea. Primești confirmarea pe email.' },
        ...(otherSports.length ? [{ question: `Ce alte sporturi pot juca în ${city}?`, answer: `Tot în ${city} găsești pe Spotivity și ${list(otherSports.map(other => noun(other, 'ro')), 'ro')}.` }] : []),
        bookingFaq('ro', '')[2]
      ] },
    hu: { title: `${capital(plural)} – ${city} | Online foglalás | Spotivity`, heading: `${capital(plural)} – ${city}`,
      description: `${city}: ${counted(sport, 'hu', count)} a Spotivityn${bases.length ? ` (${baseText})` : ''}. Nézd meg az óradíjakat és a szabad időpontokat, és foglalj online.`,
      intro: `${city}: ${counted(sport, 'hu', count)} a Spotivityn${bases.length ? ` (${baseText})` : ''}.${prices.length ? ` Óradíj: ${priceRange(prices, 'hu')}.` : ''} Válassz pályát, nézd meg a szabad időpontokat, és foglalj online.`,
      faq: [
        { question: `Hány ${singular} van itt: ${city}?`, answer: `A Spotivityn ${counted(sport, 'hu', count)} érhető el itt${bases.length ? ` (${baseText})` : ''}.` },
        ...(prices.length ? [{ question: `Mennyibe kerül egy ${singular} itt: ${city}?`, answer: `A közzétett óradíj: ${priceRange(prices, 'hu')}. A pontos árat a foglalási űrlapon látod, a megerősítés előtt.` }] : []),
        { question: `Hogyan foglalhatok ${accusative(singular)} itt: ${city}?`, answer: 'Válassz pályát a listából, jelöld ki a dátumot és egy vagy több egymást követő szabad órát, majd erősítsd meg a foglalást. A visszaigazolást e-mailben kapod meg.' },
        ...(otherSports.length ? [{ question: `Milyen más sportokat játszhatok itt: ${city}?`, answer: `Ugyanitt ezek is elérhetők a Spotivityn: ${list(otherSports.map(other => noun(other, 'hu')), 'hu')}.` }] : []),
        bookingFaq('hu', '')[2]
      ] },
    en: { title: `${capital(plural)} in ${city} – book online | Spotivity`, heading: `${capital(plural)} in ${city}`,
      description: `${capital(plural)} in ${city}: ${counted(sport, 'en', count)} on Spotivity${bases.length ? ` at ${baseText}` : ''}. See prices, check the schedule and book online.`,
      intro: `Spotivity lists ${counted(sport, 'en', count)} in ${city}${bases.length ? `, at ${baseText}` : ''}.${prices.length ? ` The published price is ${priceRange(prices, 'en')}.` : ''} Choose a court, check the schedule and book the right time online.`,
      faq: [
        { question: `How many ${plural} are there in ${city} on Spotivity?`, answer: `Spotivity lists ${counted(sport, 'en', count)} in ${city}${bases.length ? `, at ${baseText}` : ''}.` },
        ...(prices.length ? [{ question: `How much does a ${singular} cost in ${city}?`, answer: `The published price is ${priceRange(prices, 'en')}. You see the exact price in the booking form before you confirm.` }] : []),
        { question: `How do I book a ${singular} in ${city}?`, answer: 'Pick a court from the list, choose the date and one or more consecutive free hours, then confirm the booking. You receive the confirmation by email.' },
        ...(otherSports.length ? [{ question: `What other sports can I play in ${city}?`, answer: `In ${city} Spotivity also lists ${list(otherSports.map(other => noun(other, 'en')), 'en')}.` }] : []),
        bookingFaq('en', '')[2]
      ] }
  };
  return copy[language];
}

export function basePage(language, { base, city, courts, sports }) {
  const sportText = list(sports.map(sport => noun(sport, language)), language);
  return {
    ro: { title: `${base} – Bază sportivă în ${city} | Spotivity`, heading: `${base} — ${city}`, eyebrow: `Bază sportivă · ${city}`,
      description: `${base}, bază sportivă în ${city}: ${courtsCount('ro', courts)}${sports.length ? ` (${sportText})` : ''}. Vezi terenurile și rezervă online pe Spotivity.`,
      intro: `Bază sportivă în ${city}${sports.length ? `, cu ${sportText}` : ''}.` },
    hu: { title: `${base} – sportközpont, ${city} | Spotivity`, heading: `${base} — ${city}`, eyebrow: `Sportközpont · ${city}`,
      description: `${base} sportközpont, ${city}: ${courtsCount('hu', courts)}${sports.length ? ` (${sportText})` : ''}. Nézd meg a pályákat, és foglalj online a Spotivityn.`,
      intro: `Sportközpont – ${city}${sports.length ? `. Pályák: ${sportText}` : ''}.` },
    en: { title: `${base} – sports centre in ${city} | Spotivity`, heading: `${base} — ${city}`, eyebrow: `Sports centre · ${city}`,
      description: `${base}, sports centre in ${city}: ${courtsCount('en', courts)}${sports.length ? ` (${sportText})` : ''}. See the courts and book online on Spotivity.`,
      intro: `Sports centre in ${city}${sports.length ? ` with ${sportText}` : ''}.` }
  }[language];
}

// Questions of one court page: its own price, how to book it, a taken hour
// (the waiting list), cancellation and the sport's own question. Only rules
// that hold for every court; the price is the published one.
export function courtFaq(sport, language, { court, price }) {
  const money = price === null || price === undefined ? null : format[language].format(price);
  const cancel = bookingFaq(language, '')[2];
  const own = {
    ro: [
      ...(money ? [{ question: `Cât costă o oră la ${court}?`, answer: `Tariful publicat este ${money} lei pe oră. Prețul exact și totalul le vezi în formularul de rezervare, înainte să confirmi.` }] : []),
      { question: `Cum rezerv ${court}?`, answer: 'Deschide programul de pe această pagină, alege data și una sau mai multe ore libere consecutive, apoi confirmă rezervarea. Confirmarea o primești pe email.' },
      { question: `Ce fac dacă ora pe care o vreau la ${court} e ocupată?`, answer: 'Pe ora ocupată apeși „Anunță-mă”. Dacă cine a rezervat anulează, primești un email și poți rezerva tu ora. O ia primul care o rezervă.' }
    ],
    hu: [
      ...(money ? [{ question: `Mennyibe kerül egy óra itt: ${court}?`, answer: `A közzétett óradíj ${money} lej. A pontos árat és a végösszeget a foglalási űrlapon látod, a megerősítés előtt.` }] : []),
      { question: `Hogyan foglalhatom le ezt a pályát: ${court}?`, answer: 'Nyisd meg az időpontokat ezen az oldalon, válaszd ki a dátumot és egy vagy több egymást követő szabad órát, majd erősítsd meg a foglalást. A visszaigazolást e-mailben kapod meg.' },
      { question: `Mi a teendő, ha a kívánt óra foglalt itt: ${court}?`, answer: 'A foglalt órán kérj értesítést. Ha a foglaló lemondja, e-mailt kapsz, és lefoglalhatod az órát. Az kapja meg, aki elsőként foglal.' }
    ],
    en: [
      ...(money ? [{ question: `How much is an hour at ${court}?`, answer: `The published price is RON ${money} per hour. You see the exact price and the total in the booking form before you confirm.` }] : []),
      { question: `How do I book ${court}?`, answer: 'Open the schedule on this page, choose the date and one or more consecutive free hours, then confirm the booking. You receive the confirmation by email.' },
      { question: `What if the hour I want at ${court} is taken?`, answer: 'Ask to be notified on the taken hour. If the booking is cancelled, you get an email and can book the hour yourself. The first person to book it gets it.' }
    ]
  }[language];
  return [...own, cancel, SPORT_EXTRA[language][sport]];
}

export function courtPage(sport, language, { court, base, city }) {
  const singular = noun(sport, language, 1), place = base ? `${base}, ${city}` : city;
  return {
    ro: { title: `${court}${base ? `, ${base}` : ''} – ${singular} în ${city} | Spotivity`, heading: `${court} — ${city}`, eyebrow: `${capital(singular)} · ${city}`,
      description: `Rezervă terenul ${court} (${singular}) în ${city}${base ? `, la ${base}` : ''}. Consultă tariful publicat și verifică programul actualizat pe Spotivity.`,
      intro: `${capital(singular)} în ${city}${base ? `, în baza sportivă ` : '.'}` },
    hu: { title: `${court}${base ? `, ${base}` : ''} – ${singular}, ${city} | Spotivity`, heading: `${court} — ${city}`, eyebrow: `${capital(singular)} · ${city}`,
      description: `${court} ${singular} foglalása – ${place}. Nézd meg az óradíjat és a friss szabad időpontokat a Spotivityn.`,
      intro: `${capital(singular)} – ${city}${base ? '. Sportközpont: ' : '.'}` },
    en: { title: `${court}${base ? `, ${base}` : ''} – ${singular} in ${city} | Spotivity`, heading: `${court} — ${city}`, eyebrow: `${capital(singular)} · ${city}`,
      description: `Book ${court}, a ${singular} in ${city}${base ? ` at ${base}` : ''}. See the published price and check the live schedule on Spotivity.`,
      intro: `${capital(singular)} in ${city}${base ? ', at the sports centre ' : '.'}` }
  }[language];
}

// Exact Romanian strings of the shared shell (aria labels and texts without a
// translation key) and their Hungarian/English versions for generated pages.
export const SHELL_TEXT = {
  hu: {
    'Navigare principală': 'Fő navigáció', 'Caută un teren': 'Pálya keresése', 'Profilul meu': 'Profilom', 'Deschide meniul': 'Menü megnyitása',
    'Meniu principal': 'Főmenü', 'Spotivity — pagina principală': 'Spotivity — főoldal', 'Fotografiile sporturilor': 'Sportfotók',
    'Rezervă un teren': 'Pálya foglalása', 'Vizualizare site': 'Oldal előnézete', 'Înapoi la administrare': 'Vissza az adminisztrációhoz',
    'Tenis de picior': 'Lábtenisz', 'Oprește schimbarea fotografiilor': 'Képváltás szüneteltetése', 'Urmărește-ne pe Instagram': 'Kövess minket az Instagramon',
    'Caută rapid un teren': 'Gyors pályakereső', 'Caută terenuri după sport și oraș': 'Pályák keresése sport és város szerint', 'Caută terenuri și baze sportive': 'Pályák és sportközpontok keresése', 'Caută teren sau bază': 'Pálya vagy sportközpont keresése', 'Teren, bază, sport sau oraș': 'Pálya, sportközpont, sport vagy város', 'Teren sau bază': 'Pálya vagy központ', 'Alege sportul': 'Válassz sportot', 'Toate sporturile': 'Minden sport', 'Alege orașul': 'Válassz várost',
    'Toate orașele': 'Minden város', 'Caută': 'Keresés', 'Limba site-ului': 'Az oldal nyelve', 'Limba': 'Nyelv', 'Ghiduri': 'Útmutatók', 'Sporturi': 'Sportok',
    'Toate sporturile și orașele': 'Minden sport és város', 'Descoperă': 'Felfedezés'
,
    // Public sections of the shared shell (the open-match cards and the admin screens stay in Romanian).
    'Vezi terenurile': 'Pályák megtekintése', 'Vezi terenurile — Fotbal': 'Pályák megtekintése — Foci', 'Vezi terenurile — Baschet': 'Pályák megtekintése — Kosárlabda',
    'Teren de fotbal': 'Focipálya', 'Teren de baschet': 'Kosárlabdapálya', 'Teren de tenis': 'Teniszpálya', 'Teren de volei': 'Röplabdapálya', 'Teren de tenis de picior': 'Lábteniszpálya',
    'Terenuri Fotbal': 'Focipályák', 'Terenuri Baschet': 'Kosárlabdapályák', 'Terenuri Tenis': 'Teniszpályák', 'Terenuri Volei': 'Röplabdapályák', 'Terenuri Tenis de picior': 'Lábteniszpályák',
    'Fotbal': 'Foci', 'Baschet': 'Kosárlabda', 'Tenis': 'Tenisz', 'Volei': 'Röplabda', 'Sport': 'Sport',
    'Meciuri deschise': 'Nyitott meccsek', 'Meciurile mele': 'Meccseim', 'Lipsește cineva la meci? Intră cu contul tău și joacă. Prețul se împarte la toți jucătorii și se plătește la teren.': 'Hiányzik valaki a meccsről? Lépj be a fiókoddal, és játssz. Az árat a játékosok megosztják, és a pályán fizetik.',
    'Pentru cluburi și baze sportive': 'Kluboknak és sportközpontoknak', 'Înscrie-ți baza sportivă': 'Regisztráld a sportközpontodat', 'Ai unul sau mai multe terenuri? Trimite-ne detaliile și hai să le aducem mai aproape de jucători.': 'Van egy vagy több pályád? Küldd el az adatokat, és közelebb visszük őket a játékosokhoz.', 'Înscrie baza sportivă': 'Sportközpont regisztrálása',
    'Orașul ales': 'A kiválasztott város', 'Baze sportive': 'Sportközpontok', 'Baza sportivă': 'Sportközpont', 'Închide': 'Bezárás', 'Închide formularul de rezervare': 'Foglalási űrlap bezárása'
  },
  en: {
    'Navigare principală': 'Main navigation', 'Caută un teren': 'Find a court', 'Profilul meu': 'My profile', 'Deschide meniul': 'Open menu',
    'Meniu principal': 'Main menu', 'Spotivity — pagina principală': 'Spotivity — home page', 'Fotografiile sporturilor': 'Sport photos',
    'Rezervă un teren': 'Book a court', 'Vizualizare site': 'Site preview', 'Înapoi la administrare': 'Back to administration',
    'Tenis de picior': 'Foot tennis', 'Oprește schimbarea fotografiilor': 'Pause photo rotation', 'Urmărește-ne pe Instagram': 'Follow us on Instagram',
    'Caută rapid un teren': 'Quick court search', 'Caută terenuri după sport și oraș': 'Search courts by sport and city', 'Caută terenuri și baze sportive': 'Search courts and sports centres', 'Caută teren sau bază': 'Find a court or centre', 'Teren, bază, sport sau oraș': 'Court, centre, sport or city', 'Teren sau bază': 'Court or centre', 'Alege sportul': 'Choose a sport', 'Toate sporturile': 'All sports', 'Alege orașul': 'Choose a city',
    'Toate orașele': 'All cities', 'Caută': 'Search', 'Limba site-ului': 'Site language', 'Limba': 'Language', 'Ghiduri': 'Guides', 'Sporturi': 'Sports',
    'Toate sporturile și orașele': 'All sports and cities', 'Descoperă': 'Explore',
    'Vezi terenurile': 'Explore courts', 'Vezi terenurile — Fotbal': 'Explore courts — Football', 'Vezi terenurile — Baschet': 'Explore courts — Basketball',
    'Teren de fotbal': 'Football pitch', 'Teren de baschet': 'Basketball court', 'Teren de tenis': 'Tennis court', 'Teren de volei': 'Volleyball court', 'Teren de tenis de picior': 'Foot tennis court',
    'Terenuri Fotbal': 'Football pitches', 'Terenuri Baschet': 'Basketball courts', 'Terenuri Tenis': 'Tennis courts', 'Terenuri Volei': 'Volleyball courts', 'Terenuri Tenis de picior': 'Foot tennis courts',
    'Fotbal': 'Football', 'Baschet': 'Basketball', 'Tenis': 'Tennis', 'Volei': 'Volleyball', 'Sport': 'Sport',
    'Meciuri deschise': 'Open matches', 'Meciurile mele': 'My matches', 'Lipsește cineva la meci? Intră cu contul tău și joacă. Prețul se împarte la toți jucătorii și se plătește la teren.': 'Missing a player? Sign in and join the game. The price is split between all players and paid at the court.',
    'Pentru cluburi și baze sportive': 'For clubs and sports centres', 'Înscrie-ți baza sportivă': 'Register your sports centre', 'Ai unul sau mai multe terenuri? Trimite-ne detaliile și hai să le aducem mai aproape de jucători.': 'Do you run one or more courts? Send us the details and we will bring them closer to players.', 'Înscrie baza sportivă': 'Register your sports centre',
    'Orașul ales': 'Chosen city', 'Baze sportive': 'Sports centres', 'Baza sportivă': 'Sports centre', 'Închide': 'Close', 'Închide formularul de rezervare': 'Close the booking form'
  }
};
