# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Prosjektet

Timeglass er en norsk PWA (Progressive Web App): et digitalt timeglass der sanden
oppfører seg som i et ekte, fysisk timeglass. Brukeren velger en varighet, og
sanden renner fra øvre til nedre kammer. Glasset kan snus når som helst, og det
kan legges ned for å stoppe sanden.

**Målet er fysisk troverdighet.** Hver endring i sand- eller timerlogikken skal
sjekkes mot seksjonen «Slik oppfører et ekte timeglass seg» nedenfor.

---

## Slik oppfører et ekte timeglass seg

Dette er spesifikasjonen. Simuleringen skal gjenskape alt som står her.

### 1. Oppbygning
- To like glasskamre (bulber) er satt sammen med et smalt **halsparti (nakke)**.
  Glasset er **punktsymmetrisk**: snur du det 180°, ser det likt ut.
- Kamrene er avrundet øverst, men smalner av som en **kjegle** ned mot halsen.
  Veggene nær halsen er **brattere enn sandens rasvinkel**. Ellers ville sand
  blitt liggende igjen på «skuldrene», og timeglasset ville aldri tømt seg helt.
- Halsen er bare noen få korn bred. Den bestemmer hvor fort sanden renner.
- Glasset står mellom to treplater (topp og bunn) som holdes sammen av stolper.

### 2. Sandmengden er konstant (bevaring)
- Ingen korn forsvinner, og ingen nye korn kommer til. Sand i øvre kammer + sand
  i nedre kammer (+ korn i fritt fall) = alltid samme totalmengde.
- **Tiden som gjenstår er sanden som ligger i øvre kammer.** Det er alt et timeglass
  «vet».

### 3. Strømningen er konstant, uansett hvor mye sand som er igjen
- I motsetning til vann i en vannklokke renner sand med **jevn hastighet**. Det
  er derfor timeglass fungerer som klokker.
- Årsaken er at korn som presses mot hverandre fører trykket over i veggene
  (**Janssen-effekten**). Trykket ved halsen avhenger derfor ikke av hvor høy
  sandsøylen er.
- Hastigheten avhenger bare av halsens bredde og kornstørrelsen
  (**Beverloos lov**: Q ∝ √g · (D − k·d)^2.5).
- Konsekvens for koden: én sandmengde tilsvarer én tid, lineært. Halvparten av
  sanden i toppen betyr halvparten av tiden igjen.

### 4. Øvre kammer: trakt og krater
- Sanden tømmes **ikke** jevnt ovenfra som en væskeflate som synker.
- Kornene rett over halsen faller først. Det lager en **trakt eller et krater**
  (en omvendt kjegle) midt i overflaten, mens sanden langs veggene ligger stille.
  Dette kalles *funnel flow*.
- Kornene glir ned kraterveggene mot midten med omtrent **rasvinkelen** som
  helning (ca. 30–35° for tørr sand).
- Mot slutten ligger bare en tynn rest igjen langs de skrå veggene. Den sklir ned,
  og de aller siste kornene renner gjennom.

### 5. Halsen og sandstrålen
- Kornene går gjennom halsen noen få om gangen, i en **jevn og tynn stråle**.
- Under halsen faller kornene fritt og **akselererer** (tyngdekraften). Strålen er
  derfor tynn og rett, og treffer toppen av haugen i nedre kammer.
- Strålen stopper idet øvre kammer er tomt. Den tynner ikke gradvis ut.

### 6. Nedre kammer: kjeglehaug
- Kornene lander på toppen av haugen, midt under halsen, og **ruller nedover
  sidene**. Det bygger en **kjegle** med rasvinkelens helning.
- Sanden spretter nesten ikke. Kollisjonene er uelastiske, og energien forsvinner
  i friksjon.
- Med jevne mellomrom går det **små ras** nedover kjeglesidene.
- Når kjeglen når veggene, vokser haugen oppover, med toppen fortsatt i midten.
- Korn som lander med fart, ruller lenger enn korn som ligger i ro. Den aktive
  overflaten blir derfor litt slakere (dynamisk rasvinkel) enn den statiske.

### 7. Å snu timeglasset
- Når glasset snus 180°, havner sanden fra nedre kammer øverst og omvendt.
  Totalmengden er uendret.
- **Gjenstående tid etter snuing = sanden som lå i bunnen før snuing.**
  Eksempel: 60 s timeglass, 10 s har rent, du snur → 10 s igjen.
- Rett etter snuingen **raser og faller sanden** i begge kamrene. Sanden i det nye
  øvre kammeret lå mot det som nå er «taket». Den faller ned på traktveggene og
  finner veien til halsen. Det går derfor et kort øyeblikk før strålen er i gang.
  Sanden i det nye nedre kammeret faller ned mot den brede bunnen.
- Mens glasset er på vei rundt (vannrett), renner det nesten ingenting.
- Du kan snu et **ferdig** timeglass. Da starter det på nytt med full tid.
- Du kan snu et **nettopp startet** timeglass. Da ligger nesten all sanden i
  bunnen, og det blir nesten ingen tid igjen.

### 8. Å legge glasset ned
- Ligger timeglasset på siden, stopper sanden fordi den ikke når halsen.
  Det er den fysiske måten å «pause» på. Reiser du det opp igjen, fortsetter det
  der det slapp.

### 9. Ferdig
- Timeglasset er ferdig når øvre kammer er tomt. Da ligger all sanden i en kjegle
  i bunnen, og strålen har stoppet.

---

## Slik modellerer koden dette

### Filer
| Fil | Ansvar | DOM? |
|---|---|---|
| `sandClock.js` | Den autoritative tidsmodellen: `top`, `bottom`, `total`, `tick(dt)`, `flip()` | Nei |
| `sandGrid.js` | Sandfysikk som cellulær automat, glassgeometri, port i halsen | Nei |
| `hourglassView.js` | Tegner glass, treverk, sand og stråle på canvas | Ja |
| `main.js` | Appen: skjermer, tilstander, animasjonsløkke, snu/legge ned | Ja |
| `test/*.test.js` | Tester for bevaring, snuing, drenering, krater og kjegle (`node --test`) | Nei |
| `arkiv/` | Gammel, mislykket versjon (Matter.js / partikler). Ikke i bruk. | – |

### Prinsipper
1. **`SandClock` er sannheten om tid.** Det er et lineært regnskap av sand
   (punkt 2 og 3): `top + bottom === total` hele tiden. `flip()` bytter verdiene.
   Ingen tid trekkes fra mens glasset snus eller ligger nede.
2. **`SandGrid` er sannheten om korn.** Rutenettet er 97 × 170 celler, og hver
   celle er tom eller har ett korn (med fargevariasjon). Kornene beveger seg etter
   enkle lokale regler:
   - fall rett ned og akselerer (`G`, maks `VMAX` celler per steg)
   - ellers skrått ned til venstre eller høyre (statisk rasvinkel ca. 45° på rutenettet)
   - korn med fart (nylig landet) kan rulle 2 til siden og 1 ned (slakere
     dynamisk rasvinkel)
   - ellers ligg i ro.

   Krateret i toppen og kjeglen i bunnen er **ikke** kodet inn. De oppstår av seg
   selv fra disse reglene, slik de gjør i virkeligheten.
3. **Porten i halsen kobler korn og tid.** Et korn kan bare krysse midtlinjen
   (rad `MID`) når det er «kreditt»: `kreditt = korn i topp − mål`, der
   `mål = ceil(totalKorn · clock.top / clock.total)`. Strømmen blir dermed
   konstant (punkt 3), og kornene i toppen stemmer alltid med tiden som vises.
4. **Snuing = rotasjon.** CSS roterer canvas 180° mens simuleringen står stille.
   Når animasjonen er ferdig, snus rutenettet (`cells.reverse()` er nøyaktig 180°
   rotasjon), og CSS-rotasjonen settes tilbake til 0 uten overgang. Tegningen er
   punktsymmetrisk, så byttet synes ikke. Etterpå faller sanden på plass med vanlig
   fysikk (punkt 7).
5. **Legge ned = sideveis tyngdekraft.** Mens glasset ligger (CSS 90°), kjøres
   `grid.step('side')`. Tyngdekraften peker da mot +x i rutenettet (= ned på
   skjermen). Sanden raser mot siden, men porten er helt stengt i begge retninger,
   og klokken står stille.
6. **Geometrien må kunne tømmes.** Vegghelningen i kjeglepartiet er 0,8 celler
   sideveis per rad (< 1). Dermed kan korn alltid gli diagonalt langs veggen.
   En test verifiserer at alt renner ut.
7. **Bakgrunnsfane:** Klokken bruker veggtid. Kommer man tilbake etter lang tid,
   flytter `fastForward()` kornene direkte fra toppen til haugen i bunnen.

### Regler for endringer
- Endrer du geometri eller bevegelsesregler: kjør `npm test`. Testene sjekker
  bevaring, drenering, krater, kjegle og symmetri.
- Ikke la visningen bestemme tiden, og ikke la tiden flytte korn direkte (bortsett
  fra `fastForward`).
- Tegningen må være punktsymmetrisk (topp og bunn tegnes som en rotert kopi).
  Ellers blir det et synlig hopp etter snuing.

## Kommandoer

```bash
npm run dev      # utviklingsserver (Vite)
npm run build    # produksjonsbygg
npm run preview  # forhåndsvis bygg
npm test         # node --test test/
```

## Versjon
Versjonen står to steder og skal oppdateres samtidig:
- `package.json` → `version`
- `index.html` → `#versionBtn`

## Avhengigheter
Ingen i produksjon. Utvikling: `vite`, `vite-plugin-pwa`, `@playwright/test`
(for skjermbilder og røyktest).

## PWA
Fullskjerm, stående format, service worker kun i produksjon, `lang="no"`.
Skjermlåsen holdes våken (Wake Lock) mens timeglasset går.

## Språk
UI-tekster er på norsk. Kommentarer kan være på norsk eller engelsk.
