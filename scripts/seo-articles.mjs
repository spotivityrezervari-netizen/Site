// Guides (blog) and the "Povestea noastră" page, Romanian only for now.
// Body blocks: { h2 }, { p }, { ul: [...] }. Text is plain (escaped on output);
// a block may link to a sport page with { link: { sport, text } }.
// A page with draft: true is generated with noindex, stays out of the sitemap
// and is not linked from anywhere. Set draft to false once the text is final.

export const ARTICLES = Object.freeze([
  {
    slug: 'cum-alegi-ghetele-de-fotbal',
    sport: 'Fotbal',
    published: '2026-12-14',
    title: 'Cum îți alegi ghetele de fotbal: crampoane, mărime și teren',
    // Shorter title for search results (with " | Spotivity" at most 60 characters); the page heading keeps the full one.
    seoTitle: 'Cum alegi ghetele de fotbal: crampoane și mărime',
    description: 'Ce ghete de fotbal alegi pentru gazon sintetic, iarbă naturală sau sală: tipurile de crampoane (FG, AG, TF, IC), mărimea corectă și îngrijirea lor.',
    summary: 'Tipul de teren decide crampoanele. Află ce înseamnă FG, SG, AG, TF și IC, cum verifici mărimea și cum îți păstrezi ghetele în formă.',
    body: [
      { p: 'Ghetele potrivite te țin stabil, îți protejează gleznele și genunchii și durează mai mult. Cea mai importantă alegere nu e marca sau culoarea, ci suprafața pe care joci de obicei. Abia apoi contează mărimea, materialul și forma piciorului.' },
      { h2: 'Pornește de la teren: ce înseamnă FG, SG, AG, TF și IC' },
      { p: 'Producătorii marchează ghetele cu prescurtări care arată pentru ce suprafață sunt făcute:' },
      { ul: [
        'FG (firm ground): crampoane de plastic pentru iarbă naturală uscată sau ușor umedă. Sunt alegerea clasică pentru stadioane cu gazon natural.',
        'SG (soft ground): crampoane mai lungi, adesea metalice, pentru iarbă naturală udă sau moale. Nu se folosesc pe gazon sintetic: îl rup, iar multe baze sportive le interzic.',
        'AG (artificial grass): multe crampoane scurte și rotunde, făcute pentru gazonul sintetic modern, cu granule de cauciuc. Majoritatea terenurilor de închiriat din orașe sunt de acest tip.',
        'TF (turf): talpă de cauciuc cu știfturi mici, pentru gazon sintetic scurt și tare sau pentru terenuri mai vechi. Sunt confortabile și la meciurile lungi.',
        'IC sau IN (indoor): talpă plată, care nu lasă urme, pentru sală, parchet sau tartan.'
      ] },
      { p: 'Dacă joci aproape mereu pe sintetic, alege AG sau TF. Ghetele FG merg și pe unele terenuri sintetice, dar se uzează mai repede acolo, iar crampoanele lor pot prinde prea tare gazonul. Producătorii nu le recomandă pentru asta.' },
      { h2: 'Mărimea: cum verifici că ghetele se potrivesc' },
      { ul: [
        'Probează ghetele după-amiaza, când piciorul e puțin mai umflat, și cu șosetele de fotbal pe care le porți la meci.',
        'În față trebuie să rămână între jumătate de centimetru și un centimetru între degetul mare și vârful ghetei. Ghetele stau mai fix decât încălțămintea obișnuită.',
        'Călcâiul nu trebuie să alunece când mergi sau fugi pe loc. O gheată care alunecă provoacă bășici.',
        'Mărimile diferă de la un producător la altul. Măsoară-ți lungimea tălpii în centimetri și compară-o cu tabelul mărcii, nu doar cu numărul EU.',
        'Dacă ai laba piciorului lată, caută modele „wide” sau din piele, care se mulează mai ușor.'
      ] },
      { h2: 'Materialul: piele sau sintetic' },
      { p: 'Pielea naturală se mulează după picior și e foarte confortabilă, dar absoarbe apa și cere mai multă îngrijire. Materialele sintetice și cele tricotate sunt mai ușoare, se usucă mai repede și își păstrează forma, dar se adaptează mai puțin la picior. Pentru un jucător amator care joacă o dată sau de două ori pe săptămână pe sintetic, un model sintetic din gama de mijloc este de obicei cel mai bun raport calitate-preț.' },
      { h2: 'Ghete pentru copii' },
      { p: 'Copiii cresc repede, dar o gheată prea mare cu două numere îi face să se împiedice. Lasă cel mult un centimetru în față și preferă închiderea cu scai la cei mici. Pentru copii, ghetele TF sunt o alegere sigură pe aproape orice teren sintetic.' },
      { h2: 'Cum îți îngrijești ghetele' },
      { ul: [
        'După meci, scoate branțul, desfă șireturile și curăță noroiul și granulele de pe talpă.',
        'Lasă-le să se usuce la temperatura camerei, cu hârtie de ziar în interior. Nu le pune pe calorifer sau la soare puternic: lipiciul și materialul se deformează.',
        'Ține-le într-un sac aerisit, nu închise în geanta de sport.',
        'Verifică din când în când crampoanele. Cele tocite alunecă, iar cele rupte pot răni.'
      ] },
      { h2: 'Pe scurt' },
      { p: 'Pentru terenurile de fotbal de închiriat, cu gazon sintetic, cea mai bună alegere sunt ghetele AG sau TF, probate cu șosete de fotbal și cu puțin loc liber în față. Când ai ghetele, următorul pas e terenul.', link: { sport: 'Fotbal', text: 'Vezi terenurile de fotbal de pe Spotivity' } }
    ]
  },
  {
    slug: 'cum-alegi-racheta-de-tenis',
    sport: 'Tenis',
    published: '2026-12-14',
    title: 'Cum îți alegi racheta de tenis: cap, greutate, mâner și racordaj',
    seoTitle: 'Cum alegi racheta de tenis: cap, greutate, mâner',
    description: 'Ce rachetă de tenis alegi ca începător sau avansat: mărimea capului, greutatea, echilibrul, mânerul, racordajul și racheta potrivită pentru copii.',
    summary: 'Mărimea capului, greutatea și mânerul fac diferența dintre o rachetă care te ajută și una care te obosește. Iată cum alegi.',
    body: [
      { p: 'O rachetă potrivită face jocul mai ușor și îți protejează brațul. Cele mai multe rachete pentru adulți au aceeași lungime, așa că diferențele importante sunt la cap, greutate, echilibru, mâner și racordaj.' },
      { h2: 'Mărimea capului' },
      { ul: [
        'Cap mare (105–115 inch²): zonă de lovire mai largă și mai multă putere. Iartă loviturile care nu sunt pe centru, deci e potrivit pentru începători.',
        'Cap mediu (98–102 inch²): echilibru între putere și control. Este alegerea celor mai mulți jucători de club.',
        'Cap mic (93–97 inch²): mult control, dar cere lovituri precise și o tehnică bună.'
      ] },
      { h2: 'Greutatea și echilibrul' },
      { p: 'Greutatea fără racordaj e trecută de obicei pe rachetă sau pe cutie. Rachetele ușoare, de 255–285 de grame, se mânuiesc ușor și sunt bune pentru începători și juniori mari. Cele de 300 de grame sau mai mult sunt mai stabile la impact și transmit mai puține vibrații, dar obosesc un braț neantrenat.' },
      { p: 'Echilibrul arată unde e greutatea. O rachetă „head light” (mai ușoară în cap) e mai manevrabilă la fileu. Una „head heavy” dă mai multă putere de pe fundul terenului. Pentru început, alege un echilibru neutru sau ușor „head light”.' },
      { h2: 'Mărimea mânerului' },
      { p: 'În Europa mânerul se notează L0–L4 (în SUA 4–4 1/2 inch). Ca să o afli, măsoară de la linia din mijlocul palmei până în vârful degetului inelar. Măsurătoarea corespunde aproximativ astfel: 10,2 cm pentru L0, 10,5 cm pentru L1, 10,8 cm pentru L2, 11,1 cm pentru L3 și 11,4 cm pentru L4.' },
      { p: 'Dacă ești între două mărimi, alege-o pe cea mică și adaugă un overgrip. Un mâner prea gros obosește încheietura, iar unul prea subțire te face să strângi prea tare racheta.' },
      { h2: 'Racordajul' },
      { ul: [
        'Modelul 16x19 (16 corzi verticale și 19 orizontale) dă mai mult efect și putere, iar 18x20 dă mai mult control.',
        'Corzile multifilament sau din sintetic sunt confortabile și potrivite pentru majoritatea jucătorilor amatori.',
        'Corzile de poliester sunt rezistente și bune pentru efect, dar sunt rigide. Dacă ai dureri de cot, evită-le sau cere o tensiune mai mică.',
        'Tensiunea obișnuită este de aproximativ 22–26 kg. O tensiune mai mică dă mai multă putere, iar una mai mare dă mai mult control.'
      ] },
      { h2: 'Rachete pentru copii' },
      { p: 'Copiii folosesc rachete mai scurte, alese după înălțime: de la 19 inch pentru cei foarte mici până la 25–26 inch în jurul vârstei de 9–12 ani. Copilul trebuie să poată ține racheta cu brațul întins, lângă corp, fără ca ea să atingă pământul.' },
      { h2: 'Încearcă înainte să cumperi' },
      { p: 'Multe magazine și cluburi au rachete demo. Joacă măcar o oră cu racheta înainte să o cumperi: confortul în braț contează mai mult decât specificațiile. Dacă simți dureri de cot sau de încheietură, revino la o rachetă mai grea și mai flexibilă și la un racordaj mai moale.' },
      { h2: 'Pe scurt' },
      { p: 'Ca începător, caută un cap de 100–110 inch², o greutate de 260–285 de grame, mânerul potrivit palmei tale și corzi confortabile. Apoi cel mai bun antrenament e jocul.', link: { sport: 'Tenis', text: 'Vezi terenurile de tenis de pe Spotivity' } }
    ]
  }
]);

export const ABOUT = Object.freeze({
  slug: 'povestea-noastra',
  draft: true,
  title: 'Povestea noastră | Spotivity',
  heading: 'Povestea noastră',
  description: 'Cine suntem și de ce am creat Spotivity, platforma de rezervări online pentru terenuri de sport.',
  body: [
    { p: 'CIORNĂ, de completat de echipa Spotivity. Pagina nu apare pe Google și nu are niciun link pe site până nu e gata.' },
    { h2: 'Ce este Spotivity' },
    { p: 'Spotivity este o platformă unde găsești și rezervi online terenuri de fotbal, baschet, tenis, volei și tenis de picior. Alegi orașul și sportul, vezi orele libere și rezervi în câteva secunde, cu sau fără cont. Confirmarea vine pe email.' },
    { h2: 'De ce am creat-o' },
    { p: '[De completat: cum a pornit ideea, ce problemă ați întâlnit când rezervați terenuri, de unde sunteți.]' },
    { h2: 'Cine suntem' },
    { p: '[De completat: echipa, câteva cuvinte despre fiecare, dacă doriți.]' },
    { h2: 'Pentru bazele sportive' },
    { p: 'Administratorii își gestionează din Spotivity terenurile, tarifele, programul, rezervările și prezența, iar clienții îi găsesc mai ușor online. Orice bază sportivă se poate înscrie din formularul de pe pagina principală.' },
    { h2: 'Contact' },
    { p: 'Ne poți scrie la contact@spotivity.ro.' }
  ]
});
