# PokeVault — Údaje pre Google Play Console (SK)

Skopíruj tieto texty do Google Play Console → **Grow → Store presence → Main store listing**
a do sekcie **Policy → App content**.

---

## 1) MAIN STORE LISTING

### Názov aplikácie (App name) — max 30 znakov
```
PokeVault
```

### Krátky popis (Short description) — max 80 znakov
```
Skenuj Pokémon karty, sleduj hodnotu zbierky a obchoduj s komunitou.
```

### Celý popis (Full description) — max 4000 znakov
```
PokeVault je tvoj kompletný spoločník pre zbierku Pokémon kariet. Naskenuj kartu fotoaparátom, okamžite ju rozpoznaj a zisti jej aktuálnu trhovú hodnotu. Sleduj, ako rastie hodnota celej tvojej zbierky v reálnom čase.

HLAVNÉ FUNKCIE

• Skenovanie kariet — odfotografuj kartu a aplikácia ju automaticky rozpozná a ocení.
• Hromadné skenovanie — pridaj viac kariet naraz a ušetri čas.
• Hodnota zbierky — sleduj celkovú hodnotu svojej zbierky a jej vývoj.
• Zbierka a wishlist — organizuj karty, ktoré vlastníš, aj tie, ktoré chceš získať.
• Kompletnosť setov — pozri si, koľko kariet ti chýba do dokončenia jednotlivých setov.
• Grading — odhad stavu a kvality karty.
• Trhovisko — vytváraj ponuky a nakupuj karty od ostatných zberateľov.
• Obchody (trades) — vymieňaj karty priamo s inými používateľmi.
• Komunita — zdieľaj príspevky, sleduj feed a diskutuj s ostatnými zberateľmi.
• Správy — komunikuj s ostatnými pri obchodoch a predaji.
• Cenové upozornenia — nastav si sledovanie a dostaň upozornenie pri zmene ceny.
• Rebríčky a úspechy — súťaž s komunitou a odomykaj odznaky.
• Zapečatené produkty — sleduj aj hodnotu boosterov a boxov.

PRE KOHO JE APLIKÁCIA
Pre zberateľov, ktorí chcú mať prehľad o hodnote svojej zbierky, aj pre obchodníkov,
ktorí kupujú, predávajú a vymieňajú karty.

PREMIUM
Odomkni pokročilé funkcie s predplatným Premium (neobmedzené skenovanie, export a ďalšie).

Ceny kariet sú orientačné a slúžia na informačné účely.

PokeVault nie je pridružený k spoločnosti Nintendo, The Pokémon Company ani Game Freak.
Všetky názvy a obrázky kariet patria ich vlastníkom.
```

### Kategória aplikácie (Category)
- **App or game:** App
- **Category:** Lifestyle *(alternatíva: Entertainment)*
- **Tags:** collecting, trading cards, price tracker, marketplace, hobbies

---

## 2) GRAPHICS (obrázky) — čo nahrať

| Prvok | Rozmer | Poznámka |
|---|---|---|
| App icon | 512 × 512 px, PNG (32-bit) | Máš v `assets/images/icon.png` — ak treba, zväčši na 512×512 |
| Feature graphic | 1024 × 500 px, PNG/JPG | POVINNÉ. Banner s logom PokeVault na tmavom (#0C0C0C) pozadí + žltý akcent #FFD54A |
| Screenshoty telefón | 2 až 8 ks, min. 320 px, pomer 16:9 alebo 9:16 | Odfoť z appky: Domov, Skenovanie, Zbierka, Trhovisko, Profil |

Tip na screenshoty: sprav ich priamo z bežiacej aplikácie (najlepšie obrazovky:
`home`, `scan`, `collection`, `deals`/marketplace, `profile`).

---

## 3) APP CONTENT (Policy → App content)

### Privacy policy URL (POVINNÉ)
Po nasadení (Publish) použi verejnú adresu tvojho backendu:
```
https://<TVOJA-BACKEND-ADRESA>/api/privacy
```
(Stránka je už vytvorená a funkčná. Adresu backendu nájdeš po nasadení v deploy paneli.
Podmienky používania sú na `.../api/terms`.)

### App access (prístup pre recenzentov)
Aplikácia teraz podporuje **prihlásenie e-mailom a heslom** (popri Google), takže
recenzenti Google sa dostanú dnu bez závislosti na Google účte.
Vyber: **"All or some functionality is restricted"** a pridaj pokyny:
```
Na úvodnej obrazovke zadajte e-mail a heslo a ťuknite na "Sign in".
Testovacie konto:
E-mail: review@pokevault.app
Heslo: ReviewPass123
```
> Toto konto je už vytvorené a funkčné. (Prihlásenie cez Google funguje len v reálnom
> builde, nie vo web/Expo Go — preto pre recenziu použi e-mail + heslo vyššie.)

### Ads (reklamy)
- Obsahuje reklamy? **Nie** (aplikácia neobsahuje reklamy).

### Content rating (IARC dotazník)
- Kategória: **Utility / Productivity / Communication**
- Násilie/sex/drogy: **Nie**
- **Používatelia môžu medzi sebou komunikovať / zdieľať obsah:** **ÁNO**
  (aplikácia má trhovisko, správy a sociálny feed — toto MUSÍŠ priznať)
- Zdieľanie polohy: **Nie**
- Očakávaný rating: PEGI 3 / Everyone (s poznámkou o interakcii používateľov)

### Target audience (cieľová skupina)
- Vek: **13+** (nie je určená deťom)
- Nie je cielená na deti.

### Data safety (bezpečnosť údajov) — čo priznať
Zbierané údaje:
- **Personal info:** meno, e-mailová adresa (cez Google prihlásenie)
- **Photos:** fotografie kariet (na rozpoznanie)
- **App activity:** obsah vytvorený používateľom (zbierka, ponuky, príspevky, správy)
- **Financial info:** história nákupov (predplatné Premium cez Stripe)
Vlastnosti:
- Údaje sú **šifrované pri prenose** (HTTPS): **Áno**
- Používateľ môže **požiadať o zmazanie údajov / konta**: **Áno**
- Predaj údajov tretím stranám: **Nie**

### Government apps / Financial features / Health
- Government app: **Nie**
- Financial features: **Nie** (Premium je len predplatné, nie finančná služba)
- Health: **Nie**

---

## 4) STORE SETTINGS — kontakt
- **Support email:** support@pokevault.app *(alebo tvoj vlastný e-mail)*
- **Website:** (voliteľné)
- **Phone:** (voliteľné)

---

## 5) APP DETAILS (Release → identifikácia)
- **Package name / Application ID:** `com.emergent.pokemoncardtracker.b3hhf2`
- **Verzia:** 1.0.0
- Toto sa musí zhodovať s tvojím nahraným APK/AAB.

> Odporúčanie: Google Play už roky vyžaduje pri nových appkách formát **AAB (Android App Bundle)**,
> nie APK. Ak máš len APK, vygeneruj build vo formáte AAB cez tlačidlo **Publish** v Emergent.
