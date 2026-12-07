# Camperwijzer: ontwerp v2

Status: voorstel, december 2026. Dit document beschrijft hoe Camperwijzer groeit van losse checklists naar een gezins-app met reistijdlijn, taken per persoon en pushmeldingen.

## 1. Doel

- **Eén plek** voor alles wat we over onze camper weten: handleidingen, checklists, landenregels en video's.
- **De juiste taak op het juiste moment** bij de juiste persoon: inpakken, vertrekken, aankomen, tussenstop, weer vertrekken, thuiskomen.
- **Samen afwerken**: iedereen in het gezin ziet live wat gedaan is, wie wat doet en wat nog open staat.
- **Werkt onderweg**: installeerbaar op Android, bruikbaar zonder bereik in de bergen.

## 2. Uitgangspunten

- **Geen persoons- of reisgegevens in de repository.** De repo is openbaar. Namen, e-mailadressen, reisdata, campings en voertuignummers staan alleen in Firestore. Een openbare reisplanning verraadt wanneer het huis leeg staat.
- **Toegang:** inloggen met elk Google-account met een bevestigd e-mailadres; de app is nog **alleen op uitnodiging**: een nieuw account wacht op goedkeuring door een beheerder of komt binnen via een uitnodiging van een gezin (§11a). Gezinsgegevens alleen voor leden van de groep.
- **Taal:** Nederlands is de brontaal; de app is er ook in het Engels, Frans, Duits en Spaans (Meer › Taal, en op het welkomstscherm). Eerste keer: de taal van de browser, anders Nederlands. UI-teksten staan in `src/i18n/messages/*.ts` (Nederlands meegebundeld, de rest per taal een eigen chunk; ontbrekende sleutel → Nederlands). Inhoud (taken, gids, landen) krijgt per taal een overlay in `src/data/i18n/<taal>/*.json` met dezelfde sleutels; wat ontbreekt blijft Nederlands. De gekozen taal staat ook in `members/{uid}.lang`, zodat meldingen in die taal komen. Video's: Engels heeft de voorkeur, dan Nederlands, Duits alleen als er niets anders is (§9.3).
- **Bronvermelding:** elk advies toont waar het vandaan komt en of het extern is gecontroleerd (§9.2).
- **Klein houden:** statische site op GitHub Pages, Firebase (project `camperwijzer-cabc`) als enige backend. Geen eigen server.

## 2a. Techniek

- **Web-app:** React + TypeScript + Vite, routering met React Router, Firebase Web SDK (Auth, Firestore met offline-cache, Messaging). Opmaak in Material 3-stijl zonder zware UI-bibliotheek. Gebouwd door een GitHub Action en gepubliceerd op GitHub Pages (`camperwijzer.bleeken.eu`).
- **Gedeelde logica:** `src/model` (datamodel) en `src/engine` (checklists en planning) zijn pure TypeScript zonder browser- of Firebase-code, zodat de Cloud Functions dezelfde code gebruiken.
- **Backend:** Cloud Functions (2e generatie, europe-west1) voor geplande meldingen en het verwerken van locatiegebeurtenissen.
- **Android (fase 2):** Capacitor-schil om dezelfde web-app. Zo klein mogelijk native deel: geofencing (eigen plugin, ± 150 regels Kotlin), native pushmeldingen met actieknoppen, native Google-inlog, terugknop, statusbalk en splash. React Native is overwogen maar valt af: volledige herbouw, zwaardere builds en een web-versie die minder goed werkt.
- **Oude app:** de eerste versie staat in `legacy/` tot v2 live gaat.

## 3. Gezin, leden en profielen

### 3.1 Groep
Een **groep** is het gezin. Alle trips, voertuigen en taken horen bij een groep. Eén (goedgekeurde) persoon maakt de groep en nodigt de anderen uit op het e-mailadres van hun Google-account (elk domein). Na het eerste inloggen accepteren ze de uitnodiging en zijn ze lid; dat geldt meteen als goedkeuring (§11a).

### 3.1a Gezin is optioneel
Een gezin maken is geen voorwaarde meer om de app te gebruiken.

- **Eigen ruimte.** Wie inlogt zonder groep en zonder openstaande uitnodiging, krijgt meteen een eigen groep: "Camper van <voornaam>" (of "Mijn camper"), met zichzelf als beheerder en de standaardprofielen. Dat is een gewone groep: alle paden blijven `groups/{g}/...` en de regels zijn dezelfde. Er is geen `solo`-veld; "alleen" betekent: precies één lid en geen openstaande uitnodiging. Zo werken bestaande groepen ongewijzigd. Het aanmaken gebeurt op de plek waar vroeger het gezin gemaakt werd (het onboardingscherm, dus pas als iemand tot de app is toegelaten) en leest eerst `users/{uid}` opnieuw, zodat er nooit een tweede groep ontstaat.
- **Uitnodiging eerst.** Staat er bij het inloggen een uitnodiging klaar, dan ziet de gebruiker die eerst (zoals vroeger) en kiest: lid worden, of *Eerst zelf beginnen*.
- **Zachte duw.** Zolang iemand alleen is, staat op het tripsoverzicht en op de tab Gezin een kaart *Samen op pad?* (delen van checklists, taken en meldingen) met **Gezin maken** (naam kiezen, daarna de eerste persoon uitnodigen) en **Niet nu**. *Niet nu* wordt per toestel onthouden (localStorage); op de tab Gezin blijft een kleine regel *Gezin maken* staan.
- **Later toch uitgenodigd.** Een uitnodiging voor een ander gezin verschijnt op de tab Gezin (en als kaart op het tripsoverzicht). Bij **Lid worden**:
  1. de uitnodiging wordt verzilverd zoals altijd (lid + index + uitnodiging weg, één batch) en het gezin wordt de actieve groep (volgorde in `users/{uid}.groups`);
  2. is de eigen ruimte **leeg** (geen trips en geen voertuigen, en jij bent het enige lid), dan wordt ze opgeruimd: profielen, plaatsen, openstaande uitnodigingen en de groep zelf, daarna je lidmaatschap en de index;
  3. staan er **wel trips of een voertuig** in, dan blijft de eigen ruimte gewoon bestaan. Er wordt **niets verhuisd**: dat vraagt nieuwe trip-id's, verwijzingen naar voertuigen, afvinkhistorie van anderen en server-geschreven weerberichten, en een kind mag in het gezin geen trips maken. Vóór het accepteren zegt de app dat duidelijk ("Je trips en camper gaan niet mee, ze blijven bewaard"). Onder Gezin → *Wisselen* kun je terug naar de eigen ruimte (dat zet die groep vooraan in de index).
- Opruimen is twee batches, omdat elke verwijdering in de groep de beheerdersrol aan het einde van de batch vraagt. Lukt de tweede niet, dan staat er een verwijzing naar een groep die niet meer bestaat; *Wisselen* slaat die over. Door de server geschreven logboeken (`notifications`) kunnen clients niet wissen; die blijven als wees achter (in een lege ruimte zijn er geen).
- Regels: een groep starten, een uitnodiging verzilveren terwijl je al in een groep zit en de index herschikken waren al toegestaan. Eén aanvulling: het profiel *Iedereen* mag weg, maar alleen in dezelfde batch als de groep zelf (en dat mag alleen een beheerder). `tests/rules` test dit pad, ook met de echte clientfuncties.

### 3.2 Leden
Per lid: weergavenaam, e-mail, profielen, meldingsvoorkeuren, stille uren. Kinderen hebben een eigen account en telefoon en zijn gewoon lid.

### 3.3 Profielen (rollen)
Een **profiel** is een groep mensen waaraan je taken toewijst. Iemand kan meerdere profielen hebben.

| Standaardprofiel | Voorbeeldtaken |
|---|---|
| **Iedereen** | Eigen tas inpakken, ski-spullen klaarzetten |
| **Ouders** | Vignet, verzekering, campingmail, gas, stroom |
| **Chauffeur** | Bandenspanning, kettingen, rondje om de camper, rijden met de automaat |
| **Kinderen** | Eigen spullen, opstap/deurmat binnen, lampjes uit |
| **Keuken** | Koelkast, boodschappen, water |

Profielen zijn vrij aan te passen: toevoegen, hernoemen, leden wisselen.

### 3.4 Toewijzen en oppakken
- Elk checklistitem heeft een **standaardprofiel** uit de inhoud (bv. vignet → Ouders).
- Per trip kun je een item **toewijzen** aan een ander profiel of aan één persoon.
- Iedereen kan een open item **oppakken** ("Ik doe het"). Dan zien de anderen wie ermee bezig is en krijgen zij er geen melding meer over.
- Afvinken blijft voor iedereen mogelijk; de app toont wie het deed en wanneer.
- Filter in de lijst: **Mijn taken** · **Mijn profielen** · **Alles**.

## 4. Voertuigprofiel

Een groep kan meer voertuigen hebben; een trip kiest er één.

- **Basis:** merk/model/jaar, toegestane massa, leeg gewicht en laadvermogen, lengte/breedte/hoogte, zit- en slaapplaatsen, zoet- en afvalwatertank, brandstof, versnellingsbak.
- **Kies je camper:** een nieuw voertuig begint met een zoekbare lijst (merk → model) of **Leeg beginnen**. De catalogus (`src/features/vehicle/catalogue.ts`, apart geladen) bevat alleen seriegegevens uit prijslijsten van de fabrikant, met modeljaar en bron per model; wat de fabrikant niet vermeldt, blijft leeg. Het voertuig onthoudt `templateId`, zodat het scherm blijft tonen: "Gegevens modeljaar … volgens fabrikant — controleer je eigen camper".
- **Uitrusting als schakelaars:** verwarming (type, elektrisch vermogen), gas (flessen, type, DuoControl, EisEx, externe gasaansluiting), koelkast (absorber/compressor), accu (AGM/lithium), zonnepanelen, fietsendrager (max. gewicht), luifel, hefbed, TV/SAT, banden (3PMSF) en kettingen.
- **Onderhoud met datums:** standaardpunten APK, gaskeuring, dichtheidscontrole, onderhoudsbeurt chassis, Truma-onderhoud, gasdrukregelaar en slangen, banden (leeftijd), accu, brandblusser, verbanddoos en hesjes; elk met vervaldatum, interval in maanden en (na **Gedaan**) `lastDone`. Data blijven leeg: het gezin vult de echte datums in; intervallen en bronnen staan in `src/model/maintenance.ts`. Punten zijn te wijzigen, toe te voegen en te verwijderen. Statuschip: *Te laat* · *Vandaag* · *Binnen 30 dagen* · *Ok*. **Gedaan** zet `lastDone` op vandaag en schuift de vervaldatum een interval op (meteen opgeslagen).
- **Elders in de app:** één regel op het tripsoverzicht als iets te laat is of binnen 30 dagen vervalt (tik → voertuig), en op de trip en de voorbereidingsmomenten wat vóór de terugkomst verloopt ("Gaskeuring verloopt tijdens de reis").
- **Pechhulp** (`vehicle.breakdown`): dienst uit een lijst (ANWB, NKC, Touring, VAB, ADAC, ÖAMTC, *Via mijn autoverzekering*, *Anders*), nummer vanuit het buitenland, optioneel nummer in eigen land, lid-/polisnummer en notitie. Een keuze vult de nummers in die op de officiële website van de dienst staan (bron en controledatum per dienst in `src/model/breakdown.ts`); zonder gecontroleerd nummer blijft het leeg. Zolang een trip onderweg is (fase *onderweg*/*op stop*, of tussen vertrek en terugkomst) staat bovenaan de trip en op het tripsoverzicht een rustige kaart **Pech onderweg?**: bellen met één tik, lidnummer om te kopiëren en 112. Zonder gegevens: een verwijzing naar de camper. De taak `pechhulp-nummer` toont dienst en nummer; zonder nummer vraagt `pechhulp-invullen` om het in te vullen (voorwaarde `{"breakdown.phone": {"set": false}}`).
- **Geen chassis-, serie- of ordernummers** in de app.

De inhoud gebruikt deze schakelaars als voorwaarde (§9.2). Gaat de accu later van AGM naar lithium, dan verandert het accu-advies vanzelf.

## 5. Trips als tijdlijn

### 5.1 Trip
Naam, voertuig, seizoen, skitrip ja/nee, landen in volgorde, aantal volwassenen en kinderen, **vertrekdatum en -tijd**, terugkomstdatum.

### 5.1a Trips hergebruiken
- **Trip kopiëren** (icoon op de trip, of *Begin vanaf een eerdere trip* bij een nieuwe trip; alleen volwassenen): je kiest een nieuwe vertrekdatum en naam (het jaartal in de naam schuift mee). Vertrek, alle aankomsten en vertrekken van stops en de terugkomst schuiven evenveel kalenderdagen op; de lokale tijden blijven (wandkloktijden, dus zomer-/wintertijd verschuift niets). Mee: camper, landen, seizoen/ski, mensen, tijdzone, stops (nieuwe id's `s1…`, met plaats, locatie, campinggegevens en stookwijze), eigen taken (nieuwe id's, stopgebonden taken volgen hun stop) en optioneel de boodschappenlijst (niet afgevinkt, niet opgepakt) en toewijzingen aan leden en profielen die nog bestaan. Niet mee: afvinken en oppakken, fase (begint in *voorbereiding*), weer, gasstand, gebeurtenissen en meldingslogboek. Alles in één batch (bij een heel lange boodschappenlijst meer batches); de bestaande per-document-regels volstaan (`src/features/trips/tripCopy.ts`, `copyData.ts`).
- **Eigen vaste taken** (`groups/{g}/customItems/{id}`): een eigen taak *Bij elke trip* staat vanzelf op de lijsten van elke trip, ook in de pushmeldingen. Zelfde vorm als een eigen taak van een trip, zonder stop: een stopmoment (bv. aankomst bestemming) geldt voor elke stop van dat soort. Beheer onder Gezin › *Eigen vaste taken*; in een lijst kan een volwassene een eigen taak omzetten (*Maak vaste taak* / *Alleen deze trip*). Het document-id blijft gelijk, dus de sleutel `eigen-{id}` en wat al afgevinkt was blijven. Schrijven: alleen volwassenen (zoals profielen en voertuigen); kinderen voegen eigen taken per trip toe.

### 5.2 Stops
Een trip heeft een lijst **stops**, elk met naam, plaats, aankomst en vertrek:

| Type | Betekenis |
|---|---|
| **Tussenstop** | Eén nacht onderweg: snelle opstelling, kort vertreklijstje |
| **Bestemming** | Meerdere nachten: volledige opstelling, dagelijkse controles |

### 5.3 Campinggegevens per stop
Optioneel per stop, en ze sturen de checklists:

- stroom: ampère, bemeterd of inbegrepen, prijs per kWh, stekker (CEE/Schuko)
- water: kraan op de plek ja/nee, in de winter alleen centraal
- afvalwater op de plek (en in welke zones)
- gas: aangesloten op het gasnet (gas op de plek), flessenruil (staal/alu, maten)
- stoken op deze stop: gas, gas + elektrisch of elektrisch (alleen Combi E; standaard volgens de ampère)
- skibus, toeristenbelasting, aankomst- en vertrektijden
- notities en vragen aan de camping

### 5.4 Fase van de trip
De trip weet waar je bent: **voorbereiding → onderweg → op stop X → terug thuis**. De fase gaat vooruit op drie manieren, in deze volgorde van voorkeur:

1. **Locatie** (vanaf fase 2, zie §8.2): de telefoon merkt dat je bij een stop aankomt of er wegrijdt, ook als de app dicht is.
2. **Knoppen** in de app: **We vertrekken**, **Aangekomen**, **We vertrekken weer**, **Thuis**.
3. **Planning**: zonder signaal schuift de fase op volgens de geplande tijden.

Elke stop krijgt daarvoor een locatie (coördinaten, gekozen op een kaart of via het adres van de camping).

**Plaats zoeken op naam** (`src/features/places/`): in de stop-editor en bij de thuislocatie zoek je op naam ("Camping …", "Stellplatz …") via **Photon** (photon.komoot.io, OpenStreetMap-geocoder voor zoeken-terwijl-je-typt; Nominatim verbiedt autocomplete). Volgens de gebruiksvoorwaarden ("please be fair", zwaar gebruik wordt afgeremd, alleen voor occasioneel zoeken): minstens 3 tekens, 450 ms wachten na het typen, een verouderd verzoek wordt afgebroken en antwoorden blijven per zoekterm in het geheugen. Het verzoek bevat alleen de zoektekst, de taal en voor een stop eventueel de ligging van de vorige stop (afgerond op 2 decimalen) als voorkeur; **nooit thuis**, geen gebruikersgegevens, geen cookies of referrer. Landen van de trip sorteren de resultaten alleen lokaal. Een keuze vult locatie, land en (bij `tourism=camp_site`/`caravan_site`) het soort plek in, en naam en plaats als die nog leeg zijn; bij thuis worden alleen de coördinaten bewaard. "© OpenStreetMap" staat bij de resultaten, een link naar openstreetmap.org laat de plek controleren en coördinaten handmatig invullen blijft mogelijk (ook offline).

### 5.5 Gasverbruik en flessen
De trip houdt bij hoeveel **volle reserveflessen** er zijn en sinds wanneer de fles in gebruik open staat (`trip.gas`). Knoppen op de tripkaart: **Fles gewisseld** (de volgende fles is nu in gebruik) en **Fles bijgevuld/omgeruild** (een volle reservefles erbij); **Aanpassen** zet het aantal en de vulgraad van de fles in gebruik. Zonder gegevens: alle flessen vol bij vertrek.

De schatting (`src/engine/gas.ts`, gedeeld met de Cloud Functions) rekent per uur over de trip:
- **Waar:** thuis geen gas; op een stop volgens de stookwijze; tussen stops rijden (half de warmtevraag op gas). De fase van de trip corrigeert de planning vanaf nu.
- **Temperatuur:** min/max per dag uit weergegevens als die er zijn, anders seizoensgemiddelden (winter Alpen −5/+3 °C, elders −1/+6 °C), als dagcurve met het koudste moment om 04:00.
- **Warmtevraag** ≈ 67 W per graad onder 18 °C (± 7 m integraal). Op gas alleen: ≈ 1,3 kg/dag bij +10 °C, ≈ 2,7 kg bij 0 °C, ≈ 4,1 kg bij −10 °C. **Elektrisch** (Combi E 900/1800 W, de grootste stap die past bij ampère × 230 V − 450 W) gaat eerst; gas vult aan. Met 1800 W is in de Alpen-winter bijna geen gas nodig voor verwarmen; bij strenge vorst ('s nachts) wel.
- **Overig:** koken ≈ 0,08 kg/dag, warm water ≈ 0,1 kg/dag (alleen in de stand gas), absorptiekoelkast ≈ 0,3 kg/dag alleen op een plek zonder stroom.
- **Gasnet** op de plek: de flessen worden op die stop niet gebruikt.

Alle aannames staan als constanten (`GAS`, `SEASON_TEMPS`) bovenaan het bestand. De kaart toont kg en dagen over in de fles in gebruik en in totaal, de datum waarop de fles waarschijnlijk leeg is, en "Gasnet: flessen worden niet gebruikt" op een stop met gasnet. De tick stuurt één melding **"Gasfles bijna leeg — wissel of ruil om"** als de fles in gebruik binnen een dag leeg is (niet op het gasnet), aan wie *Gasniveau checken* heeft (standaard Ouders), met de flessenruil van de camping; stille uren gelden tot het minder dan 3 uur is.

### 5.6 Voorzieningen in de buurt
Scherm `/voorzieningen` (eigen chunk, `src/features/supplies`): lozingspunten, water, LPG, tankstations, AdBlue, supermarkten en campings/camperplaatsen uit OpenStreetMap via de Overpass API. Te openen via Meer, via de kaart *Voorzieningen in de buurt* op de trip (zolang die onderweg is, met een chip per stop) en via **LPG in de buurt** op de gaskaart als de fles in gebruik binnen een dag leeg is.

- **Waar:** rond *Mijn locatie* (GPS, pas na een tik; op Android vraagt de WebView zelf de voorgrondlocatie) of rond een stop met locatie. Nooit rond thuis, nooit op de achtergrond.
- **Privacy:** alleen de afgeronde plek (2 decimalen, ± 1 km), de straal (5/15/30 km) en de categorieën gaan de deur uit; geen eigen headers, geen cookies. Afstanden rekent de app zelf uit vanaf de echte plek.
- **Netjes gebruik:** de hoofdinstantie (overpass-api.de) is volgens haar beleid voor de OSM-gemeenschap en raadt apps af; we gebruiken de instantie van private.coffee, die gebruik in elk project toestaat (`VITE_OVERPASS_URL` om te wisselen). Eén gecombineerde query per zoekopdracht met `[timeout:25]` en `[maxsize]`, cache van een uur per (afgeronde plek, straal, categorieën) in geheugen en sessionStorage, en na 429/504 een pauze (1 min, verdubbelend tot 10 min) met een vriendelijke melding.
- **Lijst:** op afstand, met icoon, naam (of categorie), afstand, details uit de tags (LPG, diesel, AdBlue, cassette, gratis/betalend, alleen klanten, openingsuren), **Navigeren** (geo:-intent op Android, Google Maps-route met alleen de bestemming op het web) en **Bekijk op kaart** (openstreetmap.org). Bij LPG een verwijzing naar de gids *Gas in het buitenland* voor de vuladapter. Bronvermelding: © OpenStreetMap-bijdragers.

### 5.7 Gewicht en laadvermogen
Kaart **Gewicht** op de trip ("3.218 / 3.500 kg · 282 kg over", met *Ok* · *Krap* · *Te zwaar*) die het scherm `/trips/:id/gewicht` opent (eigen chunk). Het plan staat in `trips/{id}/load/plan` en is voor het hele gezin hetzelfde; alleen volwassenen wijzigen het. Zonder plan rekent de app met standaardwaarden.

- **Startpunt:** de massa rijklaar van de camper (`emptyKg`, anders massa − laadvermogen). Volgens EU 2021/535 (uitgelegd in het Carado/Sunlight-instructieboek) zit daar al in: bestuurder 75 kg, 90 % brandstof, de rijvulling water (20 L) en één volle alu-gasfles (16 kg), plus boiler en kabelhaspel. Opties af fabriek en later gemonteerde accessoires niet: die tellen apart.
- **Erbij:** personen (standaard 75 kg per volwassene, 35 kg per kind, per trip aan te passen; min de bestuurder), water boven 20 L (1 L = 1 kg, max. de tank), brandstof boven 90 % (diesel 0,84 kg/L, tank standaard 75 L), gasflessen × gewicht van een volle fles min de inbegrepen alu-fles (vol: alu 11 kg ≈ 16,5 kg, staal 11 kg ≈ 23 kg, composiet ≈ 0,55 × inhoud leeg), fietsen (e-bike 25 kg), bagage per persoon (25 kg), kampeerspullen (50 kg) en max. 6 eigen regels (snelkeuze: ski's, sneeuwkettingen 10 kg, oprijblokken, luifelspullen, barbecue, kinderspullen).
- **Status:** *Te zwaar* boven de toegestane massa, *Krap* bij minder dan 5 % marge (de massa rijklaar zelf mag ± 5 % afwijken), anders *Ok*. Fietsendrager: fietsen + drager (± 12 kg) tegen `bikeRackMaxKg`. Meer personen dan zitplaatsen: melding. Aslasten kan de app niet controleren (geen aslasten in het voertuig); de uitleg zegt dat.
- **Advies bij krap/te zwaar:** rij met 20 L water, een fles minder, alu in plaats van staal, een fiets minder, zwaar spul laag en tussen de assen, weegbrug; kort de gevolgen (DE boete vanaf ± 5 %, AT geen tolerantie en stilzetten vanaf 2 %, CH boete en uitladen; rijbewijs B tot 3.500 kg) en een link naar de gids *Gewicht & laadvermogen*.
- **Voor vertrek:** in de momenten *2 dagen vooraf*, *Inpakken* en *Vertrek* een melding als het plan krap of te zwaar is of de drager overbelast.
- Aannames en bronnen staan als constanten (`LOAD`) in `src/engine/load.ts`. De regels laten in het plan alleen bekende getallen in vaste grenzen toe; de eigen regels zijn beperkt tot 6 zodat de controle binnen het maximum van 1000 expressies per verzoek blijft.

## 6. Checklists per moment

### 6.1 Momenten

| Moment | Gepland op | Voorbeelden |
|---|---|---|
| Vooraf (14 / 7 / 2 dagen) | vóór vertrek | vignet (18-dagenregel!), camping mailen, kettingen passen, wegen |
| Inpakken | dag vóór vertrek | paklijst op maat, eigen tas per persoon |
| Vertrekochtend | vertrektijd − 2 u | rondje om de camper, water ± 20 l, EisEx aan |
| Aankomst tussenstop | aankomst | korte opstelling |
| Vertrek tussenstop | vertrek − 30 min | kort vertreklijstje + terugpakken |
| Aankomst bestemming | aankomst | volledige opstelling, stroom/gas volgens campinggegevens |
| Dagelijks op bestemming | elke avond 19:00 | winter: sneeuw op dak en schoorsteen, gasniveau, vuilwater |
| Vertrek bestemming | vertrek − 2 u | opruimen, terugpakken, rondje om de camper |
| Thuis | dag na terugkomst | legen, schoonmaken, stallingstips |

### 6.2 Neerzetten → terugpakken (paren)
Wat je bij aankomst buiten neerzet, moet bij vertrek mee. Zulke items zijn een **paar**: het aankomst-item heeft een vertrek-tegenhanger.

- Voorbeelden: slotontdooier onder de camper, oprijblokken, CEE-kabel, gasslang van de plek, ruitisolatie, deurmat, sneeuwschep.
- Wat je bij aankomst afvinkt, komt bij vertrek **verplicht** terug.
- Eigen paren kun je toevoegen ("fietsslot aan het hek").
- Staat er 30 minuten voor vertrek nog een paar open, dan volgt een extra melding (§7.3).

### 6.3 Opbouw van een lijst
Een lijst voor een moment = items uit de inhoud waarvan de voorwaarden kloppen (seizoen, ski, land, voertuiguitrusting, campinggegevens) + eigen items van de trip. Een item verschijnt nooit twee keer.

## 7. Meldingen

### 7.1 Techniek
- **Firebase Cloud Messaging** (web push). Elk toestel registreert zich na toestemming; het token staat bij de gebruiker in Firestore.
- Een **geplande Cloud Function** (europe-west1, elke 15 minuten) kijkt welke momenten aan de beurt zijn en stuurt meldingen. Een logboek per melding voorkomt dubbele meldingen.
- Tikken op een melding opent precies die checklist.
- **Afvinken vanuit de melding.** Over één taak: knop "Klaar" (`checkId`). Over meerdere taken stuurt de server `checks` mee: JSON `[{id, t}]` met de eerste open taken van de ontvanger (max. 8, tekst max. 40 tekens, max. 1500 bytes; `checksMore` = aantal dat niet in de lijst past), ruim onder de 4 KB van FCM.
  - Android: lijst in de melding en een knop "✓ taak" voor de eerste 3 taken; afvinken op de achtergrond (CompleteWorker), daarna komt dezelfde melding terug met de rest, of verdwijnt ze. De resterende lijst zit in de knoppen zelf (PendingIntent-extras), niet in opslag.
  - Web: zoveel taakknoppen als de browser toelaat (`Notification.maxActions`, vaak 2). De service worker kan niet in Firestore schrijven, dus de knop opent de checklist met `?done=<checkId>` en toont de melding opnieuw met de overige taken.
  - App open: de snackbar toont de taken (max. 3) met een afvinkknop.

### 7.2 Wie krijgt wat
- Een melding gaat naar leden met **open items** voor dat moment in hun profielen of op hun naam.
- Opgepakte items gaan alleen naar wie ze oppakte.
- Kinderen krijgen alleen hun eigen taken.
- Per lid: welke soorten meldingen aan staan, en **stille uren** (standaard 22:00–07:00; dringende vertrekmeldingen gaan wel door).

### 7.3 Herinneringen en escalatie
- Eerste melding op het geplande moment.
- Nog open na 1 uur (bij vertrek: 30 minuten vóór vertrektijd): één herinnering aan wie het item heeft, en een seintje aan **Ouders** dat er nog iets openstaat.
- Paren die bij vertrek nog open staan, worden altijd gemeld.

### 7.4 Meldingen buiten trips
- Onderhoud uit het voertuigprofiel: 30 dagen en 7 dagen vooraf en op de vervaldatum (tot 3 dagen te laat), elk één keer, aan beheerders en Ouders. In de 15-minutentick, maar voertuigen worden per groep hooguit één keer per dag gelezen (logboek `onderhoud_{datum}`); per punt `onderhoud_{voertuig}_{key}_{vervaldatum}_{30d|7d|vandaag}`. Stille uren: wachten tot een volgende tick (vanaf 12 uur gaat de melding naar wie dan wakker is). Eén melding voor alle punten van die dag, tik → voertuigscherm.
- Seizoen: voorjaarscheck (maart), wintercheck en stalling (oktober), winterbanden en kettingen (oktober).

### 7.5 Weer en wegen
- **Bronnen.** Weer: **Open-Meteo** (gratis, geen sleutel, fair use < 10.000 aanroepen per dag). Wegen in Duitsland: de officiële **Autobahn-API** (`verkehr.autobahn.de/o/autobahn`, meldingen en afsluitingen per snelweg, geen zoeken op locatie). Voor Oostenrijk is er geen vrije open API: daar gelden regels (situatieve winteruitrustingsplicht 1 november – 15 april) en links naar ÖAMTC, ASFINAG en Land Tirol. Geen scraping.
- **Punten.** Elke stop met coördinaten, plus 1–3 punten op de rechte lijn per rit. Thuis gaat **nooit** naar buiten: op ritten van of naar huis tellen alleen punten op minstens 30 km van huis (of alleen de stop als er geen thuislocatie is). Coördinaten afgerond op ± 1 km. Punten op de lijn krijgen een begrensde hoogte (max. de hoogste kant van de rit, minstens 1000 m), anders zouden bergtoppen onder de lijn steeds "veel sneeuw" geven.
- **Wanneer.** Functie `weather` om 7, 11, 15 en 18 uur, alleen voor trips die binnen 14 dagen vertrekken of onderweg zijn (Open-Meteo reikt 16 dagen); per trip twee aanroepen (hoogte + verwachting voor alle punten), niet vaker dan eens per 2 uur. Onderweg één extra kleine aanroep: de uurverwachting (temperatuur, windstoten, sneeuwval; vandaag en morgen) van alleen de stop waar het gezin vannacht staat. De Autobahn-API alleen als een rit door Duitsland vandaag of morgen is (22 snelwegen × meldingen/afsluitingen, binnen 20 km van de lijn).
- **Opslag.** `groups/{g}/trips/{t}/weather/current`: `fetchedAt`, punten met dagverwachting, ritten (reisdag, vertrekmoment, vlaggen `sneeuw`/`gladheid`/`storm`) en waarschuwingen `{level: info|let-op|gevaar, title, detail, day, stopId, moment, source}`. Alleen de functie schrijft; leden lezen.
- **Meldingen.** Om 18 uur de avond voor een reisdag één melding aan de volwassenen als er let-op/gevaar op de route staat ("Morgen sneeuw op de route"); onderweg een melding als er een nieuw gevaar op de route bijkomt. Logboek in `notifications` (`{trip}_weer_{datum}`, `{trip}_weer_gevaar_{id}`), stille uren tellen.
- **Wind en vorst op de camping** (`weer-plek`). Per nacht en stop waarschuwingen `stop-wind|stop-vorst|stop-sneeuw_{stop}_{datum}`: windstoten ≥ 50 km/u let op (luifel inrollen of vastzetten, alleen als de camper een luifel heeft; losse spullen binnen), ≥ 70 km/u gevaar (luifel ingerold laten, dakluiken en ramen dicht, neus in de wind, niet onder bomen); nachtminimum ≤ -2 °C let op (verwarming aan, bij Truma Combi de FrostControl-klep, afvalwaterkraan open met emmer of geïsoleerde tank, vers water in de warme ruimte), ≤ -10 °C gevaar (verwarming dag en nacht, gasverbruik en gaspeil, AGM/gel- of lithiumaccu); sneeuw ≥ 15 cm let op (dak, uitlaat en schoorsteen vrij, ventilatie), ≥ 30 cm gevaar (ook 's nachts, koolmonoxide). Een nacht loopt van 12 uur tot 12 uur de volgende dag (lokale tijd van de stop). Voor de stop van vannacht komen de waarden uit de uurverwachting, voor latere nachten uit de dagverwachting (minimum van de volgende ochtend). Ze staan op de weerkaart (per stop, soort en niveau één keer). Push alleen onderweg en alleen voor de stop van vannacht (fase *op stop* of het verblijf dat vannacht dekt): één per soort per stop per nacht (`{trip}_weer_plek_{stop}_{datum}_{wind|vorst|sneeuw}`); de run van 18 uur stuurt let op en gevaar, eerdere runs die dag alleen gevaar (zo vroeg mogelijk). Gevaar gaat ook door stille uren heen (zoals dringende vertrekitems); let op niet. Stop-waarschuwingen gaan niet ook als weeralarm van de route.
- **Checklist.** Voorwaarde `when.weather` (bv. `["sneeuw","gladheid"]`) op vertrekitems: het item verschijnt alleen als de verwachting voor die rit het zegt (kettingen bovenop, extra reistijd, wind). Zonder weerbericht verschijnen ze niet.
- **App.** Kaart *Weer en wegen* op het tripscherm (waarschuwingen in kleur, reisdagen, dagen per stop, live links) en een banner op de vertreklijsten.
- **Grenzen.** Rechte lijn ≠ echte route (passen en tunnels kunnen anders zijn); het weer is een modelverwachting; Autobahn-meldingen zijn live en kunnen bij vertrek al anders zijn. Altijd de live bronnen checken.

### 7.6 Tunnels, bergpassen en milieuzones
- **Inhoud.** `src/data/restrictions.json`: tunnels (gasflessen, tol), bergpassen (wintersperre per maand, grenzen voor hoogte/breedte/massa) en milieuzones (middelpunt + straal; registratie, brandstof, Crit'Air). Elk item heeft minstens één officiële bron met controledatum (`sources[].checked`); wat niet op een officiële pagina te controleren was, staat er niet in. Vertalingen van naam en uitleg in `src/data/i18n/<taal>/restrictions.json`. Landbrede plichten (Umweltplakette, Crit'Air, ZTL, vignetten) blijven in `countries.json` en de `land-*`-taken.
- **Koppelen** (`src/engine/restrictions.ts`, gedeeld met de Cloud Functions). We kennen de echte route niet: een stop binnen een zone of op ≤ 10 km van een tunnel/pas is *op je stop*; een rechte lijn tussen opeenvolgende punten (thuis → stops → thuis, thuis alleen als die bekend is en het blijft lokaal) op ≤ 30 km van een tunnel/pas, of door een zone, is *mogelijk op je route*. Zonder stoplocaties tellen alleen zones met `fallbackCountry` (Belgische LEZ) op het land. Een pas telt alleen als hij dicht is in een maand van die rit of verblijf, of als de camper een grens overschrijdt; de Nederlandse milieuzones alleen voor diesel.
- **Taken.** Voorwaarde `when.restriction: [ids]` (geldt als één ervan gekoppeld is; zonder berekende koppeling nooit): `route-eurotunnel-gas` (vooraf-7, met gasflessen), `route-streckenmaut` (vooraf-14, tot 3,5 t), `route-milieuzone-diesel` (vooraf-7), `route-pas-dicht` (vooraf-2) en `land-be-lez` (nu per zone). Het tripscherm (`useTripModel`) en de functies (`loadTripCtx`, met de thuislocatie) rekenen dezelfde koppeling uit, dus de pushmeldingen bevatten dezelfde taken, vertaald via de gewone items-overlays.
- **App.** Kaart *Onderweg letten op* op het tripscherm: per gekoppelde beperking waar (op je stop / mogelijk op je route), *dicht in deze periode* of *te hoog/zwaar*, de uitleg en de bronlinks met controledatum, plus de waarschuwing dat de rechte lijn geen echte route is.

## 8. Installeerbare app (Android)

- **Web-app-manifest** (naam, iconen 192/512 px en maskable, `display: standalone`, themakleur). Chrome op Android toont dan **App installeren**. De app krijgt een eigen icoon en opent zonder adresbalk.
- **Service worker:** bewaart de app en alle inhoud, zodat handleidingen en checklists werken zonder bereik. Firestore bewaart gegevens lokaal en synchroniseert zodra er weer verbinding is.
- De service worker ontvangt ook de pushmeldingen als de app dicht is.
- HTTPS is er al via GitHub Pages (`camperwijzer.bleeken.eu`).
- iPhone werkt ook, maar alleen na *Zet op beginscherm*.

### 8.2 Locatietriggers (ook als de app dicht is)

Een webapp, ook geïnstalleerd, kan **niet** op de achtergrond je locatie volgen: browsers geven alleen locatie terwijl de pagina open en zichtbaar is, en kennen geen geofences. Daarvoor is iets native nodig. Twee mogelijkheden:

| | **A. Eigen Android-app om de webapp heen (voorkeur)** | **B. Home Assistant Companion-app** |
|---|---|---|
| Hoe | Dezelfde webapp in een kleine Android-schil (Capacitor). Die zet via Android **geofences** rond thuis en elke stop (straal ± 300 m). Bij binnenrijden of wegrijden schrijft de app een gebeurtenis naar Firestore; de Cloud Function stuurt de meldingen. | De HA-app op elke telefoon meldt de locatie aan Home Assistant. Een automatisering stuurt de positie naar een Cloud Function, die vergelijkt met de stops van de actieve trip. |
| Voordelen | Werkt zonder extra systemen; zuinig (Android doet het geofencen); één app voor alles | Geen eigen Android-app nodig |
| Nadelen | Bouwen en ondertekenen; installeren als APK buiten de Play Store (of via interne test in de Play Console, eenmalig $25); toestemming "locatie altijd" per telefoon | Home Assistant moet van buitenaf bereikbaar zijn; meer schakels die kunnen haperen; locatie loopt via een tweede systeem |

Werking bij A:
- **Thuis verlaten** op de vertrekdag → fase *onderweg*, vertrekchecklist sluit, eerste stop wordt actief.
- **Stop binnenrijden** → fase *op stop X*, melding met de aankomstlijst (tussenstop: kort; bestemming: volledig).
- **Stop verlaten** terwijl er nog paren of vertrekitems openstaan → direct melding "Slotontdooier nog onder de camper?". Rij je echt weg, dan is dit de laatste kans.
- **Thuis binnenrijden** na de trip → thuislijst.
- Eén telefoon in de camper is genoeg; de gebeurtenis geldt voor de hele groep. Dubbele meldingen van meerdere telefoons worden samengevoegd.
- Privacy: alleen de gebeurtenis (stop, binnen/buiten, tijd) wordt opgeslagen, geen locatiespoor.

## 9. Inhoud

### 9.1 Uit de code, in databestanden
Handleidingen, checklistitems en landenregels verhuizen van `index.html` naar `data/*.json`. Dat maakt de inhoud makkelijk te controleren en bij te werken zonder de app aan te raken.

### 9.2 Vorm van een item
```json
{
  "key": "slotontdooier",
  "moment": "aankomst-bestemming",
  "pair": "slotontdooier-terug",
  "text": "Slotontdooier buiten onder de camper leggen",
  "profile": "ouders",
  "when": { "season": ["winter"], "stopType": ["bestemming"] },
  "source": { "kind": "eigen", "checked": false },
  "topic": "vorst"
}
```
- `when` kan voorwaarden bevatten op seizoen, ski, land, stoptype, voertuiguitrusting (bv. `"vehicle.heating": "combi-e"`) en campinggegevens (bv. `"site.amps": {"lt": 16}`). `lt`/`gt`/`eq` vragen een bekende waarde; `ne` geldt ook als de waarde onbekend is (bv. `"site.pitchGas": {"ne": true}`: gasniveau checken behalve op het gasnet).
- Voertuigvoorwaarden kunnen ook een getal vergelijken: `"vehicle": {"bikeRackMaxKg": {"gt": 0}}` (alleen met fietsendrager), `{"massKg": {"gt": 3500}}`, `{"gasBottles.count": {"gt": 0}}`. Een onbekend getal klopt nooit.
- **Voor elke gebruiker.** Een item noemt geen merk, model of getal van één camper, tenzij het op die uitrusting is voorwaardelijk (bv. DuoControl alleen bij `"duoControl": [true]`). Eigen waarden komen uit het voertuig via een plaatshouder: `"Drager en fietsen samen max. {bikeRackMaxKg} kg"`, `"{gasBottles.count}× {gasBottles.kg} kg"`. Een plaatshouder vraagt een voorwaarde op hetzelfde pad. `content.test.ts` controleert dit met een eenvoudige lint en twee voorbeeldgezinnen (volledig uitgeruste camper op skitrip; buscamper zonder kinderen, ski of fietsendrager op camperplaatsen in de zomer).
- Taken van het profiel **Kinderen** gaan naar **Iedereen** op een trip zonder kinderen (tenzij anders toegewezen).
- Campinggegevens hebben een soort plek (`site.kind`: `camping` of `camperplaats`) en `amps: 0` betekent geen stroom; zo krijgt een camperplaats geen receptie- of luifeltaken en een plek zonder stroom geen kabeltaken.
- `source.kind`: `oude-app`, `extern`, `correctie` of `eigen`, met link of bestandsnaam.

### 9.3 Video's
- Per handleiding de video van het eigen model.
- **Taalvoorkeur: Engels → Nederlands → Duits.** Een Duitse video blijft alleen als er geen gelijkwaardige Engelse of Nederlandse is. Het taalonderzoek staat in de lokale auditmap.
- Video's openen in YouTube; ze worden niet in de app opgeslagen.

### 9.4 Wat er inhoudelijk bij komt
- **Correcties** uit de controle van de oude app (o.a. alarmnummer politie Oostenrijk 133, koelkaststand bij kou, winterafdekking onder 6 °C, 15-minutenregel na het parkeren, afremmen op de motor met de automaat).
- **Nieuwe of uitgebreide onderwerpen:** elektrisch stoken (900/1800 W) en wat een aansluiting van 10 of 16 A aankan, EisEx, aluminium gasflessen in het buitenland, laadvermogen met vier personen, bedieningspaneel, TV/SAT, fietsendrager, onweer en hagel, diefstalpreventie, voorjaars- en wintercheck.
- **Landen:** Oostenrijk (alleen digitaal vignet, prijzen 2027, winterbanden, sectorale rijverboden in Tirol, gesloten bergwegen), Zwitserland (vignet 2027, altijd licht aan), Italië (waarschuwingsbord voor fietsendrager, regionale winteruitrusting).

## 10. Datamodel (Firestore)

```
groups/{groupId}                 naam, aangemaakt door
  members/{uid}                  naam, e-mail, profielen[], meldingen{}, stilleUren
  invites/{email}                uitnodiging, profielen[]
  profiles/{profileId}           naam, kleur
  vehicles/{vehicleId}           basis, uitrusting{}, onderhoud{}
  trips/{tripId}                 naam, voertuig, seizoen, ski, landen[], personen{}, vertrek, terug, stops[], fase, gas{}
    checks/{itemKey}             klaar, door, om, toegewezenAan, opgepaktDoor
    custom/{itemId}              tekst, moment, paar, profiel
    shopping/{itemId}            boodschappenlijst: tekst, aantal?, categorie?, gekocht (door, om), opgepaktDoor ("ik koop het"), stop?, aangemaakt door
    weather/current              weer en waarschuwingen (alleen Cloud Functions, §7.5)
  customItems/{itemId}           eigen vaste taken voor elke trip: tekst, moment, paar, profiel (§5.1a)
    load/plan                    gewichtsplan (§5.7): personen, water, brandstof, gas, fietsen, bagage, eigen regels; door, om
  places/home                    thuislocatie (coördinaten, straal)
  documents/{docId}              reisdocument (§11b): titel, soort, camper?, trip?, geldig tot?, notitie?, link?,
                                 bestand? {name, type, size}; aangemaakt door/om, door/om. Alleen volwassenen.
  events/{id}                    trip, stop, binnen/buiten, tijd, bron (locatie/knop/planning)
  notifications/{id}             logboek: moment, trip, verstuurd, aan[]
users/{uid}                      groups[]: index van de groepen van de gebruiker
  tokens/{tokenId}               FCM-token, toestel, laatst gezien
accounts/{uid}                   toegangsaanvraag: e-mail, naam, status (pending/approved/rejected),
                                 aangevraagd, beslist, door, via; alleen Cloud Functions schrijven (§11a)
```

- Item-sleutels bevatten het moment en, waar nodig, de stop (`aankomst:stop2:slotontdooier`), zodat dezelfde taak per stop apart afgevinkt wordt.
- De boodschappenlijst (`/trips/:id/boodschappen`) is één gedeelde lijst per trip: iedereen, ook kinderen, voegt toe, vinkt af en pakt op ("Ik koop het"); tekst aanpassen of verwijderen mag alleen wie het item maakte of een volwassene, en alleen volwassenen wissen alle afgevinkte items. "2x melk" wordt aantal 2 + "melk".
- De bestaande `trips/` worden eenmalig naar `groups/{groupId}/trips/` gekopieerd.

## 11. Beveiliging

- Alleen leden van een groep lezen en schrijven in die groep. Lidmaatschap wordt gecontroleerd via `members/{uid}`; nieuwe leden komen binnen via een uitnodiging op hun e-mailadres.
- Alleen het eigen, bevestigde e-mailadres kan een uitnodiging verzilveren (elk domein).
- Een groep maken, pushtokens registreren en de oude trips lezen kan alleen een goedgekeurd account (§11a).
- Kinderen kunnen afvinken en oppakken, maar geen leden, profielen of voertuigen wijzigen.
- FCM-tokens zijn alleen voor de eigenaar leesbaar; de Cloud Function leest ze met beheerrechten.
- De regels worden geschreven door de Firestore-regelspecialist en met de emulator getest voordat ze live gaan.

## 11a. Toegang: alleen op uitnodiging

Iedereen met een Google-account kan inloggen, maar de app is nog alleen op uitnodiging.

- **Status** staat in `accounts/{uid}` (`pending`, `approved`, `rejected`). Alleen de Cloud Functions schrijven dat document (admin SDK); de regels verbieden elke schrijfactie vanuit de app, dus niemand keurt zichzelf goed. Gekozen boven een custom claim voor de status: een document is meteen zichtbaar (geen token-vernieuwing nodig), de app luistert er live naar, en de beheerder kan de lijst opvragen.
- **Aanvraag.** Na het inloggen roept de app de callable `requestAccess` aan zolang er geen `accounts/{uid}` is. Die maakt een aanvraag `pending` en stuurt de beheerders van Camperwijzer een pushmelding ("Nieuwe aanvraag", tik → *Meer → Aanvragen*), behalve als er al een uitnodiging voor dat adres klaarstaat. Bestaande leden en beheerders worden meteen `approved`.
- **Wachtscherm.** Wie niet is goedgekeurd, ziet "Camperwijzer is nog alleen op uitnodiging", de status van de aanvraag, eventuele uitnodigingen (accepteren) en Uitloggen. De **Gids** en **Landen** (statische inhoud) zijn wel open; trips, gezin, camper, thuislocatie en meldingen niet.
- **Uitnodiging = goedkeuring.** Een beheerder van een gezin nodigt uit op elk e-mailadres (document-id = e-mailadres in kleine letters). Een wachtende gebruiker mag een uitnodiging op het eigen bevestigde adres accepteren; de trigger `onMemberCreated` zet `accounts/{uid}` dan op `approved` (`via: uitnodiging`).
- **Beheerder van Camperwijzer** = custom claim `admin: true` op het Firebase-account, gezet met `scripts/set-admin.mjs` (zie `functions/README.md`). Nooit een e-mailadres in de code. Alleen zij zien *Meer → Aanvragen* (wachtende accounts met naam, e-mail en tijdstip, knoppen **Goedkeuren** / **Afwijzen**) en mogen `approveUser` / `rejectUser` aanroepen; de functies controleren de claim zelf. Niet te verwarren met de rol *beheerder* binnen een gezin.
- **Regels.** `isApproved()` = claim `admin`, of `accounts/{uid}.status == 'approved'`, of lid van de eerste groep in `users/{uid}.groups`. Vereist voor: een groep maken (bootstrap), pushtokens, `users/{uid}` schrijven (behalve in de batch die een uitnodiging accepteert) en de oude `trips/`. Binnen `groups/{g}` blijft lidmaatschap de toets: lid word je alleen door goedgekeurd een groep te maken of een uitnodiging van een bestaand gezin te accepteren, dus lidmaatschap houdt goedkeuring in.
- **Bestaande gebruikers** hebben geen `accounts/{uid}`, maar zijn lid van een groep en tellen dus als goedgekeurd, in de regels én in de app, al vóór de functies draaien. Bij hun eerste `requestAccess` krijgen ze alsnog een `approved`-document (`via: lid`). Een afgewezen account kan later nog via een uitnodiging binnenkomen.

## 11b. Documenten bij de hand

Kentekenbewijs, groene kaart/IMV en polis, pechhulppas, vignet- en tolbewijzen (GO-Box), campingboekingen, ACSI/CampingCard, veerboot- en Eurotunneltickets, een link naar het Europees aanrijdingsformulier en "Overig": op de telefoon, ook offline, gedeeld binnen het gezin (*Meer → Documenten*, op het tripscherm de kaart *Documenten* en op de pechkaart *Pechhulppas en verzekering*).

- **Opslag.** Metadata in Firestore `groups/{g}/documents/{docId}` (titel, soort, camper?, trip?, geldig tot?, notitie?, link?, `file: {name, type, size}`?). Het bestand (PDF, JPEG of PNG, max. 10 MB) in Cloud Storage `groups/{g}/documents/{docId}/document.{pdf|jpg|png}`; de bestandsnaam van de gebruiker wordt nooit opgeslagen. Een document zonder bestand is alleen een notitie. Het bestand is onveranderlijk: een nieuw bestand = een nieuw document.
- **Alleen volwassenen.** Lezen én schrijven mag alleen een lid met rol *beheerder* of *lid*; kinderen zien de documenten niet (geen menu, geen tripkaart, regels weigeren). Reden: polis-, lid- en kentekennummers. Bewust geen groepsinstelling: eenvoudig en veilig.
- **Volgorde bij uploaden.** Eerst de metadata (wacht op de server), dan de upload. `storage.rules` accepteert een upload alleen als het metadata-document bestaat, door dezelfde gebruiker is gemaakt en precies dit bestand aankondigt (naam, type en grootte), het type in de lijst staat en het ≤ 10 MB is (cross-service `firestore.get`, max. 2 documenten per evaluatie: lid + metadata). Mislukt de upload, dan verwijdert de app de metadata weer. Verwijderen: eerst het bestand, dan de metadata. Een bestand toevoegen of verwijderen kan alleen online; een notitie werkt ook offline (Firestore-wachtrij).
- **Geen openbare links.** De app vraagt nooit een download-URL op; bestanden worden gelezen met de ingelogde SDK (`getBytes`). Geen documentgegevens in logs, pushmeldingen of analytics. Het scherm raadt af paspoorten en identiteitskaarten op te slaan: die horen in de officiële apps.
- **Offline.** Per document *Offline beschikbaar* (keuze per toestel); standaard aan voor documenten van de camper (kenteken, verzekering, pechhulp of gekoppeld aan een camper) en van een lopende of komende trip. De bytes staan in Cache Storage (`cw-docs-v1`, sleutel `/__cw/docs/{g}/{docId}/{bestand}`), de keuzes in `localStorage`; het documentenscherm en de tripkaart halen ontbrekende kopieën op zolang er verbinding is. Uitloggen (en elke keer dat niemand is ingelogd) wist beide; op Android ook de tijdelijke kopie van de systeemviewer.
- **Bekijken.** Afbeeldingen inline; een PDF op het web in een nieuw tabblad (object-URL), in de Android-app via de systeemviewer: de eigen plugin (`native-plugins/geofence`, `openDocument`) schrijft het bestand in de cache-map van de app en opent het via de FileProvider.
- **Verloopt.** Met *Geldig tot* toont de lijst *Verloopt binnenkort* (≤ 30 dagen) of *Verlopen*. Herinneringen via meldingen zijn er (nog) niet.

## 12. Kosten

Blaze-abonnement met een budgetwaarschuwing van €5 per maand. Verwacht: €0.
- FCM: gratis.
- Cloud Functions: ± 3.000 aanroepen per maand (gratis tot 2 miljoen).
- Cloud Scheduler: 1 taak (3 gratis).
- Firestore: ruim binnen de dagelijkse gratis limieten.
- Artifact Registry (opslag van de functie): opruimbeleid zodat het onder de gratis 0,5 GB blijft.

## 13. Fasering

| Fase | Inhoud | Klaar |
|---|---|---|
| **1. Eerste wintertrip** | Groep, leden, profielen, toewijzen/oppakken; voertuigprofiel; trip met stops en campinggegevens; checklists per moment met paren; pushmeldingen; installeerbaar op Android; winter- en Oostenrijk-inhoud en correcties | ± 11 december 2026, dan een week testen |
| **2. Na de wintertrip** | Locatietriggers met de Android-app (§8.2); inhoud naar `data/*.json` met voorwaarden; alle nieuwe onderwerpen en video's (Engels waar mogelijk); onderhouds- en seizoensmeldingen; overige landen bijwerken | januari 2027 |
| **3. Voorjaar 2027** | Accu naar lithium in het profiel en bijbehorend advies; zomerinhoud | vóór de eerste voorjaarstrip |

## 14. Open punten

- Welke standaardprofielen en wie in welk profiel: in te stellen in de app.
- VAPID-sleutel voor webpush aanmaken in de Firebase-console (Cloud Messaging → Web Push-certificaten).
- Of de oude losse `trips/` na de migratie weg mogen.
