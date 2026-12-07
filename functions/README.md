# Cloud Functions en pushmeldingen

Backend voor de meldingen (DESIGN §7) en locatiegebeurtenissen (§8.2). 2e generatie, regio `europe-west1`, Node 22.

| Functie | Trigger | Wat |
|---|---|---|
| `tick` | elke 15 minuten (Europe/Amsterdam) | Momenten die aan de beurt zijn → eerste melding; op `remindAt` → herinnering + overzicht voor Ouders |
| `weather` | 07, 11, 15 en 18 uur (Europe/Amsterdam) | Trips binnen 14 dagen of onderweg: Open-Meteo (+ Autobahn-API rond Duitse reisdagen) → `trips/{t}/weather/current`; om 18 uur voor een reisdag het weerbericht (`weer-info`, met let-op) of de gevaar-waarschuwing (`weer-alarm`), onderweg een melding bij een nieuw gevaar op de route (`weer-alarm`) en wind/vorst/sneeuw bij de stop van vannacht (`weer-plek`: om 18 uur let op en gevaar, eerder op de dag alleen gevaar; gevaar ook in stille uren; één per soort per stop per nacht); alle drie per lid uit te zetten (DESIGN §7.5) |
| `onTripEvent` | `groups/{g}/events/{id}` aangemaakt | Fase bijwerken (alleen bron `locatie`), dubbele gebeurtenissen samenvoegen, bij wegrijden met open terugpak-items een dringende melding, bij aankomst de aankomstlijst |
| `sendTestPush` | callable (ingelogd) | Testmelding naar al je eigen toestellen (knop in Instellingen) |
| `requestAccess` | callable (ingelogd, bevestigd e-mailadres) | Maakt `accounts/{uid}` aan: `pending` + push aan de beheerders van Camperwijzer (niet als er al een uitnodiging klaarstaat); bestaande leden en admins meteen `approved` (DESIGN §11a) |
| `approveUser` / `rejectUser` | callable, `{ uid }`, alleen met custom claim `admin: true` | Zet `accounts/{uid}.status` op `approved` / `rejected` (`decided`, `decidedBy`) |
| `onMemberCreated` | `groups/{g}/members/{uid}` aangemaakt | Uitnodiging geaccepteerd (of eigen groep gemaakt) → `accounts/{uid}` op `approved` (`via: uitnodiging`/`lid`) |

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

## Beheerder van Camperwijzer (custom claim)

Aanvragen goedkeuren mag alleen wie de custom claim `admin: true` heeft. Er staat bewust geen e-mailadres in de repo; zet de claim met het script (eenmalig per beheerder, de gebruiker moet al eens ingelogd zijn):

```bash
cd functions && npm ci && cd ..                          # het script gebruikt firebase-admin uit functions/
gcloud auth application-default login                    # account met rol Firebase Authentication Admin (of Owner)
node scripts/set-admin.mjs <email> --project <project-id>
node scripts/set-admin.mjs <email> --project <project-id> --remove   # rol weer afnemen
```

Daarna uit- en weer inloggen in de app (of tot een uur wachten) om een token met de claim te krijgen. Dan verschijnt *Meer → Aanvragen* en krijgt deze gebruiker een pushmelding bij elke nieuwe aanvraag (de functie zoekt de admins via de Auth-gebruikers met de claim).

## Deployen

**Toegang (DESIGN §11a).** Volgorde: eerst de functies (`requestAccess`, `approveUser`, `rejectUser`, `onMemberCreated`), dan de regels, dan de web-app en de Android-app. Andersom kan ook: bestaande leden blijven met de nieuwe regels gewoon werken (lid van een groep = goedgekeurd), alleen nieuwe accounts blijven op "aanvraag wordt verstuurd" staan tot de functies er zijn. Geen migratie nodig: bestaande leden krijgen bij hun eerste `requestAccess` vanzelf een `approved`-document. Zet ook de admin-claim (hierboven).

Volgorde bij de eerste keer:

```bash
firebase deploy --only firestore:rules     # regels met users/{uid}/tokens en groups/{g}/notifications (zie hieronder)
firebase deploy --only functions           # predeploy: typecheck, test, build
```

Daarna de web-app (GitHub Action) met `VITE_FCM_VAPID_KEY`. Logs: `firebase functions:log` of `npm run logs`.

## Firestore: wat de functies lezen en schrijven

De functies werken met beheerrechten (regels gelden niet voor ze).

- **Toegang:** lezen/schrijven `accounts/{uid}`; lezen `users/{uid}` en `groups/{g}/members/{uid}` (is iemand al lid?), collection group `invites` op `email`, Auth-gebruikers (claim `admin`) en hun `users/{uid}/tokens`.
- **Lezen:** `groups` (alle), `groups/{g}` (`timezone`), `groups/{g}/members`, `groups/{g}/trips` (filter `returnHome >= datum`), `…/trips/{t}/checks`, `…/trips/{t}/custom`, `groups/{g}/vehicles/{v}`, `users/{uid}/tokens`.
- **Schrijven:** `groups/{g}/notifications/{tripId}_weer_plek_{stopId}_{datum}_{wind|vorst|sneeuw}` (stopalarm, één per nacht), `groups/{g}/notifications/{tripId}_{momentKey}_{first|remind|exit_<eventId>}` (logboek: `tripId`, `moment`, `phase`, `to[]`, `deferred[]`, `open`, `sent`, `sentAt`, `reached[]`), `groups/{g}/notifications/evt_{tripId}_{stopId}_{enter|exit}` (slot voor het samenvoegen van gebeurtenissen), `groups/{g}/trips/{t}.phase` (alleen bij `locatie`), en verwijderen van verlopen `users/{uid}/tokens/{id}`.

De app (client) schrijft `users/{uid}/tokens/{sha256(token)}` (`token`, `platform`, `device`, `lastSeen`) en verwijdert die bij uitzetten; alleen de eigenaar mag ze lezen/schrijven. `groups/{g}/notifications` hoeft voor leden hooguit leesbaar te zijn (schrijven alleen door de functies).

## Hoe het werkt

- **Planning:** `engine.schedule(trip, group)` geeft per moment `at` (eerste melding) en `remindAt` (herinnering). Een moment wordt alleen nieuw gemeld tot 3 uur na `at`/`remindAt`, zodat een later aangemaakte trip geen oude meldingen stuurt.
- **Eén keer:** het logboekdocument wordt met `create()` gemaakt vóór het versturen; bestaat het al, dan wordt niets verstuurd.
- **Stille uren** (in de tijdzone van de groep): niet-dringende meldingen worden uitgesteld (`deferred`) en verstuurd zodra de stille uren voorbij zijn, tot de herinnering het overneemt. Dringende items en vertrekmomenten gaan altijd door.
- **Taal** (`src/i18n.ts`): elke push in de taal van de ontvanger (`groups/{g}/members/{uid}.lang`: `nl`/`en`/`fr`/`de`/`es`, ontbreekt → `nl`). Per taal wordt het bericht één keer opgebouwd (`perLang`). Taakteksten komen uit `../src/data/items.json` met de vertaling uit `../src/data/i18n/<taal>/items.json` erover (`src/content.ts`, per item en veld terugval op Nederlands; vóór het invullen van voertuigwaarden). Admin- en testmeldingen: `lang` van het lidmaatschap in de eerste groep uit `users/{uid}.groups`; `sendTestPush` accepteert ook `{ lang }`. Het weerdocument krijgt naast de Nederlandse teksten `tr.{en,fr,de,es}` per waarschuwing en traject (`src/weather/texts.ts`); Autobahn-meldingen blijven in het Duits, alleen "Afsluiting:/Melding:" wordt vertaald.
- **Meldingen zijn data-only**: de service worker (`src/pwa/sw.ts`) toont ze met de knoppen *Openen* en *Klaar*. *Klaar* (alleen bij één item) opent `/trips/{tripId}/{momentKey}?done={checkId}`; de app vinkt het item dan af.
