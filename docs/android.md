# Android-app (Capacitor)

De Android-app is dezelfde web-app in een dunne Capacitor-schil (DESIGN §2a). Het native deel is
bewust klein: geofencing voor de locatietriggers (§8.2), native pushmeldingen, native Google-inlog,
terugknop, statusbalk en opstartscherm.

## Wat is native, wat is web

| Onderdeel | Waar | Toelichting |
|---|---|---|
| Schermen, checklists, data, offline-cache | web (`src/`) | Precies dezelfde build als `camperwijzer.bleeken.eu`, verpakt in de app (`dist/` → `android/app/src/main/assets/public`). |
| Google-inlog | native + web | `nativeGoogleSignIn()` toont de Android-accountkiezer; de web-SDK logt in met de teruggegeven credential. Ook de native Firebase-SDK is ingelogd (nodig voor geofencing). |
| Pushmeldingen | native | `@capacitor-firebase/messaging`; token met `platform: 'android'` in `users/{uid}/tokens`. |
| Geofencing | native (`native-plugins/geofence`, Kotlin) | Geofences rond thuis en elke stop (300 m). Bij binnenrijden/wegrijden: direct een lokale melding en een `TripEvent` in Firestore, ook als de app dicht is. |
| Terugknop, statusbalk, opstartscherm | native | `initNative()` in `src/native/index.ts`. |

De JS-kant van alles wat native is staat in `src/native/index.ts`; op het web zijn die functies no-ops.

### Geofence-plugin

- `native-plugins/geofence` is een lokaal npm-pakket (`file:`-afhankelijkheid) met een Kotlin-deel:
  - `GeofencePlugin.kt` — API voor JS: `requestPermissions`, `checkPermissions`, `setRegions`, `clear`, `getStatus`.
  - `Geofences.kt` — bewaart de regio's (SharedPreferences) en registreert ze bij Play Services (`GeofencingClient`, ENTER + EXIT, verlopen nooit, geen initiële trigger).
  - `GeofenceReceiver.kt` — ontvangt overgangen, toont de melding ("Aangekomen bij …" / "Vertrokken van …", tik → `/trips/{tripId}`), en registreert alles opnieuw na herstart (`BOOT_COMPLETED`) of app-update (`MY_PACKAGE_REPLACED`).
  - `EventWorker.kt` — WorkManager-taak (alleen met netwerk, met herhaalpogingen) die het document schrijft.
- Geschreven document: `groups/{groupId}/events/{id}` met `{ tripId, stopId, kind: 'enter'|'exit', at (epoch ms), source: 'locatie', by: uid }`. `stopId` is `'home'` voor thuis. Het id wordt bij de overgang gekozen; een herhaalde poging overschrijft hetzelfde document.
- Alleen de gebeurtenis wordt opgeslagen, geen locatiespoor.

## Bouwen

Benodigd: Node 22+, **JDK 21** (Capacitor 9 / AGP 9), Android SDK met platform 37 en build-tools 36.
Wijs `JAVA_HOME` naar JDK 21, bijvoorbeeld de JDK van Android Studio of een eigen installatie.

```bash
npm ci
# eenmalig: android/app/google-services.json ophalen (zie hieronder)
npm run android:apk          # = vite build && cap sync android && gradlew assembleDebug
```

Of stap voor stap:

```bash
npx vite build
npx cap sync android
cd android && ./gradlew assembleDebug
```

Resultaat: `android/app/build/outputs/apk/debug/app-debug.apk`.
Openen in Android Studio kan ook: `npx cap open android`.

### google-services.json

Dit bestand hoort bij de Android-app in Firebase-project `camperwijzer-cabc`. Het is niet geheim, maar
blijft buiten git (`.gitignore`). Ophalen met de Firebase CLI (ingelogd als eigenaar van het project):

```bash
firebase apps:list ANDROID --project camperwijzer-cabc          # App ID van eu.bleeken.camperwijzer
firebase apps:sdkconfig ANDROID <appId> --project camperwijzer-cabc --out android/app/google-services.json
```

Google-inlog werkt alleen als de **SHA-1 en SHA-256** van de ondertekeningssleutel bij de app staan.
Voor een debug-build is dat de debug-sleutel van de eigen computer:

```bash
keytool -list -v -keystore ~/.android/debug.keystore -alias androiddebugkey -storepass android | grep SHA
firebase apps:android:sha:create <appId> <SHA-1> --project camperwijzer-cabc
firebase apps:android:sha:create <appId> <SHA-256> --project camperwijzer-cabc
```

Bouwt iemand anders de APK, dan moet diens debug-sleutel er ook bij (of gebruik de release-sleutel).
Haal na het toevoegen van een sleutel `google-services.json` opnieuw op.

## Installeren op een telefoon (sideloaden)

1. Zet `app-debug.apk` op de telefoon (USB, Google Drive, e-mail) of installeer via USB:
   `adb install -r android/app/build/outputs/apk/debug/app-debug.apk`.
2. Open het bestand op de telefoon. Android vraagt om **installeren uit onbekende bronnen** toe te
   staan voor de app waarmee je het opent (Bestanden, Drive, Chrome): *Instellingen → Apps →
   Speciale app-toegang → Onbekende apps installeren*. Daarna **Installeren**.
3. Play Protect kan waarschuwen dat de app onbekend is: kies *Toch installeren*.

Een nieuwere versie installeer je er gewoon overheen (zelfde sleutel nodig; anders eerst verwijderen).

## Toestemmingen op de telefoon

Eén telefoon in de camper is genoeg voor de locatietriggers; de gebeurtenis geldt voor de hele groep.

1. **Locatie: altijd toestaan.** De app vraagt eerst locatie "tijdens gebruik", legt dan uit waarom
   en opent het scherm waar je **Altijd toestaan** kiest. Laat *Nauwkeurige locatie* aan.
   Handmatig: *Instellingen → Apps → Camperwijzer → Rechten → Locatie → Altijd toestaan*.
2. **Meldingen** toestaan (Android 13+ vraagt dit apart).
3. **Batterijoptimalisatie uit** voor Camperwijzer, anders kan Android geofence-meldingen en het
   opslaan uitstellen: *Instellingen → Apps → Camperwijzer → Batterij → Onbeperkt* (Samsung: ook
   *Apparaatonderhoud → Batterij → Apps nooit in slaapstand* en Camperwijzer toevoegen).
4. Locatie van de telefoon zelf moet aan staan; met wifi-/bluetooth-scannen aan werkt het nauwkeuriger.

Geofences zijn niet op de seconde: binnenrijden wordt meestal binnen een paar minuten gemeld.

## Release ondertekenen (schets)

Voor een vaste installatie of de Play Console (interne test) is een eigen sleutel nodig:

1. Sleutel maken (eenmalig, **goed bewaren** — zonder deze sleutel kun je geen updates meer installeren):
   `keytool -genkeypair -v -keystore camperwijzer-release.jks -alias camperwijzer -keyalg RSA -keysize 4096 -validity 10000`
   Het bestand en de wachtwoorden horen niet in git (`*.jks` staat in `.gitignore`).
2. SHA-1/SHA-256 van deze sleutel toevoegen aan de Firebase-app (zie boven) en
   `google-services.json` opnieuw ophalen. Bij de Play Store ook de sleutel van *Play App Signing*.
3. In `android/app/build.gradle` een `signingConfigs { release { … } }` toevoegen die pad en
   wachtwoorden uit `~/.gradle/gradle.properties` of omgevingsvariabelen leest, en
   `buildTypes.release.signingConfig signingConfigs.release` zetten.
4. `versionCode` ophogen bij elke uitgave; bouwen met `./gradlew assembleRelease` (APK) of
   `./gradlew bundleRelease` (AAB voor de Play Console).
