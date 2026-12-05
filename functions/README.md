# Cloud Functions en pushmeldingen

Backend voor de meldingen (DESIGN §7) en locatiegebeurtenissen (§8.2). 2e generatie, regio `europe-west1`, Node 22.

| Functie | Trigger | Wat |
|---|---|---|
| `tick` | elke 15 minuten (Europe/Amsterdam) | Momenten die aan de beurt zijn → eerste melding; op `remindAt` → herinnering + overzicht voor Ouders |
| `weather` | 07, 11, 15 en 18 uur (Europe/Amsterdam) | Trips binnen 14 dagen of onderweg: Open-Meteo (+ Autobahn-API rond Duitse reisdagen) → `trips/{t}/weather/current`; om 18 uur voor een reisdag het weerbericht (`weer-info`, met let-op) of de gevaar-waarschuwing (`weer-alarm`), onderweg een melding bij een nieuw gevaar (`weer-alarm`); beide per lid uit te zetten (DESIGN §7.5) |
| `onTripEvent` | `groups/{g}/events/{id}` aangemaakt | Fase bijwerken (alleen bron `locatie`), dubbele gebeurtenissen samenvoegen, bij wegrijden met open terugpak-items een dringende melding, bij aankomst de aankomstlijst |
| `sendTestPush` | callable (ingelogd) | Testmelding naar al je eigen toestellen (knop in Instellingen) |

De code importeert `../src/model`, `../src/engine` en `../src/data` rechtstreeks; esbuild bundelt alles naar `lib/index.js` (`npm run build`). De routering (wie krijgt wat) staat in pure functies in `src/routing.ts` en `src/plan.ts`, met tests.

## Lokaal

```bash
cd functions
npm ci
npm run typecheck && npm test && npm run build
```

## Eenmalige instellingen

1. **VAPID-sleutel (webpush).** Firebase-console → *Projectinstellingen* → *Cloud Messaging* → *Web Push-certificaten* → **Sleutelpaar genereren**. Kopieer de **openbare** sleutel.
   - Lokaal: zet hem in `.env.local` in de hoofdmap: `VITE_FCM_VAPID_KEY=<sleutel>` (`*.local` staat in `.gitignore`).
   - GitHub: *Settings → Secrets and variables → Actions → Variables* → **New repository variable** `VITE_FCM_VAPID_KEY`. De build-stap in `.github/workflows/deploy.yml` moet hem doorgeven:
     ```yaml
     - run: npx vite build && cp dist/index.html dist/404.html
       env:
         VITE_FCM_VAPID_KEY: ${{ vars.VITE_FCM_VAPID_KEY }}
     ```
   - De sleutel is openbaar (zit in de app), dus een variable volstaat; een secret is niet nodig. Zonder sleutel gebruikt de Firebase-SDK zijn standaardsleutel; dat werkt meestal ook, maar een eigen sleutel is de bedoeling.
2. **API's.** Bij de eerste deploy zet de Firebase CLI zelf Cloud Functions, Cloud Build, Artifact Registry, Cloud Scheduler, Eventarc en Cloud Run aan (Blaze is vereist; het project draait al op Blaze).
3. **Firestore-locatie.** `onTripEvent` draait in `europe-west1`. Staat de Firestore-database in een andere regio dan `europe-west1`/`eur3`, zet dan `region` van die trigger in `src/index.ts` gelijk aan de databaselocatie (`firebase firestore:databases:get`).
4. **Opruimbeleid Artifact Registry** (gratis tot 0,5 GB, DESIGN §12). Elke deploy bewaart een container-image; ruim oude automatisch op:
   ```bash
   firebase functions:artifacts:setpolicy --location europe-west1 --days 1
   ```
   De CLI vraagt hier bij de eerste deploy ook om; antwoord dan met 1 dag. Controleren: Google Cloud-console → Artifact Registry → `gcf-artifacts` → *Cleanup policies*.

## Deployen

Volgorde bij de eerste keer:

```bash
firebase deploy --only firestore:rules     # regels met users/{uid}/tokens en groups/{g}/notifications (zie hieronder)
firebase deploy --only functions           # predeploy: typecheck, test, build
```

Daarna de web-app (GitHub Action) met `VITE_FCM_VAPID_KEY`. Logs: `firebase functions:log` of `npm run logs`.

## Firestore: wat de functies lezen en schrijven

De functies werken met beheerrechten (regels gelden niet voor ze).

- **Lezen:** `groups` (alle), `groups/{g}` (`timezone`), `groups/{g}/members`, `groups/{g}/trips` (filter `returnHome >= datum`), `…/trips/{t}/checks`, `…/trips/{t}/custom`, `groups/{g}/vehicles/{v}`, `users/{uid}/tokens`.
- **Schrijven:** `groups/{g}/notifications/{tripId}_{momentKey}_{first|remind|exit_<eventId>}` (logboek: `tripId`, `moment`, `phase`, `to[]`, `deferred[]`, `open`, `sent`, `sentAt`, `reached[]`), `groups/{g}/notifications/evt_{tripId}_{stopId}_{enter|exit}` (slot voor het samenvoegen van gebeurtenissen), `groups/{g}/trips/{t}.phase` (alleen bij `locatie`), en verwijderen van verlopen `users/{uid}/tokens/{id}`.

De app (client) schrijft `users/{uid}/tokens/{sha256(token)}` (`token`, `platform`, `device`, `lastSeen`) en verwijdert die bij uitzetten; alleen de eigenaar mag ze lezen/schrijven. `groups/{g}/notifications` hoeft voor leden hooguit leesbaar te zijn (schrijven alleen door de functies).

## Hoe het werkt

- **Planning:** `engine.schedule(trip, group)` geeft per moment `at` (eerste melding) en `remindAt` (herinnering). Een moment wordt alleen nieuw gemeld tot 3 uur na `at`/`remindAt`, zodat een later aangemaakte trip geen oude meldingen stuurt.
- **Eén keer:** het logboekdocument wordt met `create()` gemaakt vóór het versturen; bestaat het al, dan wordt niets verstuurd.
- **Stille uren** (in de tijdzone van de groep): niet-dringende meldingen worden uitgesteld (`deferred`) en verstuurd zodra de stille uren voorbij zijn, tot de herinnering het overneemt. Dringende items en vertrekmomenten gaan altijd door.
- **Meldingen zijn data-only**: de service worker (`src/pwa/sw.ts`) toont ze met de knoppen *Openen* en *Klaar*. *Klaar* (alleen bij één item) opent `/trips/{tripId}/{momentKey}?done={checkId}`; de app vinkt het item dan af.
