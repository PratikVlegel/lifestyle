# Voedingsdagboek

Offline web-app (PWA) voor een voedingsdagboek: check-ins op vaste tijden, mealprep-calculator, KPI's met grafieken en advies.

Live: https://pratikvlegel.github.io/lifestyle/

- Het dagboek, trainingsschema's en de optionele vergelijkingen van stemming met gewoontes blijven in de browseropslag op dit toestel. Wie toegang heeft tot dezelfde browseropslag kan die lokale gegevens ook openen. Je kan stemming, energie en optioneel stress/spanning registreren. De vergelijkingen gebruiken alleen ingevulde gestructureerde waarden; vrije notities worden niet gelezen. Ze tonen persoonlijke samenhang, geen oorzaak of diagnose. Bij een AI-verzoek stuurt de app rechtstreeks naar Anthropic je profiel (geslacht, leeftijd, lengte, activiteitsniveau, context en doelen), je vraag en maximaal 21 dagen aan geregistreerde gegevens. Je profielnaam wordt niet meegestuurd. Dit omvat kcal- en eiwittotalen per dag. Per maaltijd stuurt de app alleen het eetmoment, de omschrijving en (als beschikbaar) de kcal-schatting. Ook gewicht, slaap/CPAP, stemming, energie, stress, stappen, water, cafeïne, alcohol, nicotinevormen, frisdrank, zoetigheden en vrije notities kunnen meegaan. Activiteitsdetails, cyclusgegevens en supplementlogs worden niet in die AI-context opgenomen. Een gekozen etiketfoto wordt meegestuurd; bij Markdown-import worden maximaal 150.000 tekens verstuurd. Je eigen API-sleutel staat lokaal in de browser en wordt niet in back-ups opgenomen.
- Numerieke invoer wordt begrensd en waar nodig op gehele waarden gecontroleerd. Dagboekmetingen, maaltijdwaarden, etiketwaarden en zelf samengestelde oefeningen worden gevalideerd voordat ze worden opgeslagen.
- Zelf samengestelde oefeningen hebben een breed naamveld, optionele focus/uitleg en sets, herhalingen en rust op één regel. Via extra opties kun je ook een vasthoudtijd per herhaling en optioneel gewicht in kg vastleggen. De Bird dog-suggestie vult standaard 3 seconden vasthoudtijd in. Deze gegevens blijven behouden in actieve en bewaarde schema's en bij delen met de community. Je kunt communityoefeningen zoeken, beoordelen en in je eigen schema zetten. Een bewaarde communitykopie houdt alle trainingsweken en kan per week aangepast worden.
- Activiteiten kun je loggen met duur en ervaren intensiteit; bij wandelen, fietsen, lopen en zwemmen kun je ook afstand invullen voor een tempo-inschatting. De schatting gebruikt MET-richtwaarden uit de 2024 Adult Compendium, lichaamsgewicht en (voor wandelen) de gemeten stappen. Ze blijft grof: helling, terrein, fietsweerstand, zwemslag, conditie en individuele verschillen zijn niet bekend. Wandelen telt niet dubbel bovenop het dagtotaal aan stappen. Dit is geen meetwaarde en dient niet om eten te compenseren.
- Producten, gedeelde mealprep-recepten, trainingsschema's, oefeningen en communitybeoordelingen gaan naar Supabase wanneer je ze deelt. Een vrije notitie bij je eigen mealprep-evaluatie blijft lokaal; openbare sterren en reacties zijn zichtbaar voor communityleden. Gedeelde trainingsschema's, oefeningsbeschrijvingen en de gekozen communitynaam zijn zichtbaar voor communityleden. Een beoordeling of reactie is alleen mogelijk op content van een ander lid. Receptfoto's staan in een openbare opslagbucket en zijn bereikbaar via hun afbeeldingslink. Bij het bekijken van gedeelde recepten laadt de app alleen afbeeldingen uit deze eigen Supabase-bucket en stuurt hij geen verwijzende app-URL mee. De gedeelde bibliotheek is alleen toegankelijk voor accounts die een uitnodiging hebben aanvaard.
- Het Fitnessmaatje verzamelt vrijwillige appfeedback. Een melding en de app-pagina waarvandaan je ze opent worden naar Supabase gestuurd; dagboekgegevens worden niet automatisch meegestuurd. Bij een netwerkfout blijft de melding op dit toestel in een wachtrij. De status **Ontvangen** verschijnt pas na een serverbevestiging en blijft lokaal zichtbaar als het serveroverzicht daarna tijdelijk niet laadt. Alleen de afzender en beheerders kunnen een melding lezen; beheerders kunnen een status of antwoord plaatsen. Een beheerder kan de laatste 100 meldingen als JSON exporteren.
- In deze repo staat alleen code. **Zet hier nooit een back-up of importbestand (.json) met persoonlijke gegevens.**

## Structuur

| Bestand | Wat |
|---|---|
| `index.html` | Opmaak en schermindeling |
| `js/goal-planner.js` | Doelplanner: schatting, haalbare datum en voortgang tegenover de lijn naar je streefgewicht |
| `js/ux.js` | Tekst inkorten met "meer", inklapbare instellingen, slimme herinnering en tikfout-controle op Vandaag |
| `js/safety.js` | Herstelscherm, synchronisatie tussen tabbladen, back-upherinnering, opslaggebruik |
| `tests/` | Tests zonder afhankelijkheden: `node --test` |
| `js/config.js` | Supabase-adres en publishable key (mag openbaar, RLS beschermt de databank) |
| `js/store.js` | Datamodel, opslag, berekeningen |
| `js/charts.js` | SVG-grafieken (zonder externe bibliotheken) |
| `js/insights.js` | Offline advies, optionele AI-analyse |
| `js/mood.js` | Opt-in, lokale vergelijkingen van stemming met geregistreerde gewoontes en bronnen voor onderbouwde adviezen |
| `js/cycle.js` | Optioneel lokaal cyclus- en symptoomdagboek met persoonlijke terugblik en ondersteunende adviezen; geen fase- of ovulatievoorspellingen |
| `js/app.js` | Schermen, check-ins, mealprep, instellingen |
| `js/girth.js` | Omtrekmetingen om de 2 weken (taille, borst, bovenbeen, bovenarm, optioneel heupen en nek): instelling en geschiedenis bij gewicht, herinneringskaart op Vandaag, trendgrafieken in Inzicht en een sectie in het volledige rapport. Lokaal opgeslagen in `girth`, mee in de JSON-back-up, niet naar AI of Supabase |
| `js/home-setup.js` | Startscherm op maat: bij de intake (of later via Meer) kies je waarvoor je de app gebruikt; dat bepaalt welke kaarten, kerncijfers, snelknoppen en check-ins op Vandaag staan |
| `js/training.js` | Offline trainingsplanner: afvallen/conditie, kracht/spiermassa, lopen, terugkeer na revalidatie, marathon en HYROX |
| `js/community-exercises.js` | Gedeelde oefenbibliotheek met zoekfilters, communityreviews en toevoegen aan eigen schema's |
| `js/library.js` | Productenbibliotheek, producteditor, eenheden, barcode |
| `js/ocr.js` | Gratis tekstherkenning van etiketten op het toestel: zoekt eerst de voedingstabel, snijdt die uit, zet ze recht en leest ze in meerdere rondes. Met een eigen API-sleutel leest AI het etiket eerst; lukt dat niet, dan valt de app terug op deze tekstherkenning |
| `js/cloud.js` | Gedeelde producten, recepten, beoordelingen en foto's via Supabase (anoniem account) |
| `ocr/` | Tesseract.js 5.1.1 + Nederlands taalmodel, ZXing 0.21.3 barcodelezer voor iPhone (Apache 2.0) |
| `supabase/schema.sql` | Tabel en beveiligingsregels van de gedeelde bibliotheek |
| `supabase/006_member_write_policies.sql` | Lidmaatschap vereist voor wijzigen en verwijderen van gedeelde gegevens |
| `supabase/007_community_schema_reviews.sql` | Communitynamen, gedeelde trainingsschema's en openbare beoordelingen/reacties |
| `supabase/012_community_exercises.sql` | Zoekbare community-oefenbibliotheek met filters, ledenbeoordelingen en lidmaatschapsregels |
| `supabase/013_exercise_hold_and_weight.sql` | Optionele houdduur en gewicht voor gedeelde oefeningen |
| `supabase/019_reopen_invite.sql` | Beheerders kunnen een opgebruikte of ingetrokken uitnodigingscode opnieuw bruikbaar maken (+1 gebruik) |
| `supabase/020_app_feedback.sql` | Privé appfeedback, serverbevestiging en beheerstatus met Row Level Security |
| `supabase/018_bound_community_json_payloads.sql` | Limieten voor omvang en vorm van gedeelde trainingsschema's, receptwaarden en productbron |
| `supabase/010_private_feedback_notes.sql` | Houdt vrije mealprep-notities afgeschermd van communityleden |
| `sw.js` | Service worker (offline). Verhoog `VERSION` bij elke update. |
| `manifest.webmanifest` | Installatie als app |

## Webpush-herinneringen

Webpush gebruikt per toestel een browserabonnement. Supabase bewaart het endpoint, de encryptiesleutels, tijdzone, taal en de ID's en tijden van actieve herinneringen. Om dubbele meldingen te voorkomen bewaart Supabase per herinnering ook de lokale datum en afleverstatus; statusregels ouder dan 14 dagen worden opgeruimd. Vrije herinneringsnamen, dagboek, stemming en gezondheidsgegevens blijven lokaal. De meldingstekst is algemeen. De gebruiker kan push per toestel uitschakelen; de agenda-export blijft beschikbaar.

De databasebasis staat in `supabase/008_web_push.sql`; `supabase/009_web_push_cron.sql` maakt de Cron-taak aan. `supabase/017_webpush_retry_backoff.sql` voegt oplopende wachttijden toe voor mislukte afleveringen (5 minuten tot maximaal 6 uur), stopt na 20 pogingen en wist oudere foutdetails die een push-endpoint kunnen bevatten. De cron controleert elke minuut op herinneringen en gebruikt de tijdzone van elk toestel. Een melding kan tot zes uur na het geplande tijdstip worden ingehaald, zodat ook de oplopende retries tijd krijgen; daarna wordt die dagmelding niet meer verstuurd. De afleverledger voorkomt dubbele meldingen per lokale dag. De cron-aanroep gebruikt de openbare project-publishable key plus de aparte `PUSH_CRON_SECRET`-header; de functie weigert verzoeken zonder die geheime header. De Edge Function staat zonder JWT-controle omdat Cron geen gebruikers-JWT heeft, maar controleert altijd de aparte geheime header. Geheimen staan alleen in Supabase Secrets/Vault, nooit in deze repository. Een gebruiker moet push nog per toestel inschakelen en browsertoestemming geven. Op iPhone/iPad is daarvoor een geïnstalleerde webapp nodig. Controleer de actieve taak in Supabase met `select jobid, jobname, schedule, active from cron.job where jobname = 'lifestyle-webpush-reminders';`. Een geslaagde cronrun bevestigt dat de servertaak liep; aflevering op een toestel kan pas worden bevestigd zodra dat toestel is aangemeld. De functie verwerkt abonnementen in stabiele pagina's en heeft geen vaste limiet van 500 apparaten.

GitHub Pages publiceert alleen de browserapp; een wijziging aan `supabase/functions/send-reminders/index.ts` of een SQL-migratie wordt daardoor niet automatisch op Supabase uitgevoerd. Deploy een gewijzigde functie afzonderlijk met de ingelogde Supabase CLI: `supabase functions deploy send-reminders --project-ref gbyausuldubxktdrwfux`. Pas SQL-migraties afzonderlijk toe op de Supabase-database. Controleer na een functie-deploy dat een verzoek zonder `x-push-cron-secret` nog steeds `401` krijgt.

`supabase/020_app_feedback.sql` is op het bestaande Supabase-project uitgevoerd. De tabel, drie RLS-policies en verzendfunctie zijn gecontroleerd. Transacties met een bestaand lid- en beheerdersaccount bevestigden verzenden, teruglezen en een status met antwoord opslaan; beide testmeldingen zijn teruggedraaid en hun afwezigheid is gecontroleerd. Een anonieme REST-aanvraag kreeg `401`. De browserflow voor wachtrij, serverbevestiging en beheerantwoord is lokaal met gesimuleerde API-antwoorden getest.

## Cyclusdagboek

Het cyclus- en symptoomdagboek is optioneel en blijft in de lokale browseropslag. Het wordt niet gesynchroniseerd met Supabase, niet gedeeld met de community en uitgesloten van AI-verzoeken. Een handmatige JSON-back-up bevat de cyclusgegevens. De app voorspelt geen menstruatie, ovulatie of vruchtbare dagen en geeft geen vaste trainings- of voedingsadviezen per cyclusfase. De persoonlijke samenvatting beschrijft alleen wat iemand zelf heeft geregistreerd.

`supabase/010_private_feedback_notes.sql` is toegepast op het Supabase-project om vrije feedbacknotities uit de selecteerbare communityvelden te halen. Nieuwe vrije notities worden lokaal bewaard; gestructureerde feedback en de expliciet openbare beoordeling/reactie blijven deelbaar.

`supabase/018_bound_community_json_payloads.sql` is toegepast op productie. De drie nieuwe invoerlimieten staan bewust op `NOT VALID`: bestaande records worden niet volledig gescand, terwijl alle nieuwe of gewijzigde rijen de controles wel moeten doorstaan. Daarom kunnen oudere records nog buiten de nieuwe limieten vallen totdat ze aangepast zijn.

## Back-up en import

Een JSON-back-up bevat persoonlijke dagboek- en appgegevens. De export laat de Anthropic API-sleutel, pushabonnementen, Supabase-serverinstellingen en communitylidmaatschap/beheerdersstatus weg. Een vervangende import behoudt de vertrouwde instellingen van dit toestel en schakelt push uit; profielkeuzes en numerieke grenzen worden gevalideerd voordat gegevens worden opgeslagen.

## Wijzigingen

- **vd-1.23.0**: rustiger en sneller in gebruik.
  - Lange alinea's tonen de eerste zin, de rest staat achter "meer" (niet op het rapport, formulieren en AI-antwoorden).
  - Inzicht: eerst wat over jóu gaat (3 inzichten), algemene richtlijnen ingeklapt. Van ~850 naar ~180 zichtbare woorden.
  - Meer: doorklikken als compact menu, instellingen als inklapbare groepen die open blijven terwijl je ze aanpast. Van 6.600 naar 1.200 px.
  - Vandaag: hooguit twee kaarten tegelijk, plus één slimme herinnering: gisteren nog leeg, maaltijden zonder kcal, of een waarschijnlijke tikfout ("Klopt 3.500 kcal?", gewicht dat ineens 3 kg verspringt). Wegklikbaar per dag.
  - Dagscherm: velden die je de laatste 30 dagen niet gebruikte (CPAP, nicotine, frisdrank…) staan achter "Meer velden".
  - Meldingen tonen of iets lukte (groen ✓) of misliep (rood !, blijft langer staan).
  - Fitnessmaatje kleiner, zodat het minder over de inhoud valt.
- **vd-1.22.0**: AI werkt weer, sneller in andere talen, toegankelijker.
  - AI: `claude-sonnet-4-5` is sinds 30 november 2026 uit dienst bij Anthropic, waardoor elke AI-actie faalde. Standaard nu `claude-sonnet-5-5`; oude modelnamen worden automatisch vervangen, het model kies je uit een lijst en een geweigerd model of sleutel geeft een duidelijke melding.
  - Vertalen: `tr()` bouwde bij elke aanroep het volledige woordenboek opnieuw op. Schermen in het Engels, Frans en Duits renderen nu tot 40 keer sneller (dagboek: 248 → 6 ms op desktop).
  - 65 ontbrekende vertalingen aangevuld; een test bewaakt voortaan dat elke tekst in de code vertaald is.
  - Melding "nieuwe versie beschikbaar" voor een open app of tabblad; service worker geeft offline nooit meer `index.html` terug in plaats van een script.
  - Een prep zonder voedingswaarden (oude back-up) liet het prepscherm crashen.
  - Dagboek: eerdere dagen worden pas opgebouwd bij openklappen, per 60. Met drie jaar data van ~590 naar ~18 ms (trage gsm).
  - Toegankelijkheid: labels bij herinneringen, toetsenbord-scrollbare tabellen, kleurcontrast ≥ 4,5:1 in alle paletten (licht en donker); periodekeuze in het rapport past op 320 px.
  - Tests: `node --test` (25 tests: doelplanner, opslag/import, vertalingen, datums rond zomertijd in 6 tijdzones, release-checks) en een GitHub Actions-workflow.
  - `supabase/021_advisor_hardening.sql`: opvolging van de Supabase-advisors (uitgevoerd op 17/12/2026).
- **vd-1.21.0**: gegevensveiligheid en doelplanner.
  - Een onleesbaar dagboek wordt niet meer overschreven door een leeg dagboek: de app toont een herstelscherm (ruwe gegevens bewaren, back-up terugzetten).
  - Twee open tabbladen overschrijven elkaars invoer niet meer.
  - Herinnering op Vandaag als de laatste back-up ouder is dan 30 dagen; opslaggebruik zichtbaar in Meer.
  - Doelplanner: oordeel rustig / stevig / te zwaar met haalbare datum, extra wandelen als keuze, rekent met je werkelijke verbruik zodra er genoeg data is, voortgang op Vandaag en bij Gewicht, vertaald in EN/FR/DE.
  - Fix: een doel bewaren verlaagt je eiwit- of vezeldoel niet meer (eiwit nu minstens 1,2 g/kg).
  - Het Fitnessmaatje staat niet meer over de knoppen op invoerschermen.
- **vd-1.20.0**: Fitnessmaatje voor privé appfeedback. Offline wachtrij, serverbevestiging, status en antwoord in de app, beheerinbox en JSON-export. De database-migratie is toegepast.
- **vd-1.19.13**: de maaltijdbewerker blijft open met de ingevulde waarden wanneer opslaan mislukt, zodat opnieuw proberen mogelijk is.
- **vd-1.19.12**: het activiteitvenster blijft open als opslaan mislukt. De duur en andere keuzes blijven beschikbaar om opnieuw te proberen; dit werkt ook voor activiteiten vanuit een check-in.
- **vd-1.19.11**: onbewaarde check-ins blijven per datum binnen dezelfde browsersessie ook na paginavernieuwing beschikbaar. Na succesvol bewaren wordt het concept gewist.
- **vd-1.19.10**: check-innotities hebben dezelfde limiet van 4000 tekens als dagboeknotities. Te lange notities worden vóór opslag afgewezen.
- **vd-1.19.9**: nieuwe datumlabels en uitleg in het dagboek zijn ook vertaald voor Engels, Frans en Duits. De cacheversie van het taalbestand is bijgewerkt.
- **vd-1.19.8**: onbewaarde dagboekvelden blijven binnen dezelfde browsersessie ook na een paginavernieuwing staan. Na bewaren of verwijderen wordt dat tijdelijke concept gewist.
- **vd-1.19.7**: dag-navigatie past op een smal mobiel scherm op één regel, met toegankelijke labels voor vorige en volgende dag.
- **vd-1.19.6**: check-ins kunnen ook voor een gekozen eerdere datum worden ingevuld. Onbewaarde check-inconcepten blijven per datum beschikbaar wanneer je tussen dagen wisselt. Een mislukte opslag meldt de check-in niet langer als bewaard. Mobiele browsertest controleert nicotine, slaap, notitie en datumwissels.
- **vd-1.19.5**: op een geopende dag kun je rechtstreeks naar de vorige of volgende dag of een gekozen datum. De uitleg bij cijfers zegt nu correct dat een leeg numeriek veld onbekend betekent. Browsertests controleren terugwerkend invullen, nicotinekeuze, supplementacties, navigatie, opslaan en herladen.
- **vd-1.19.4**: niet bewaarde dagboekcijfers en notities blijven staan na nicotinekeuzes, supplementacties, hertekenen en navigatie binnen de app. Na bewaren wordt het concept gewist.

- **vd-1.19.1**: losse maaltijden bewaren alle vijf optionele voedingswaarden en zijn opnieuw te kiezen via Vaak; ze blijven lokaal en gaan mee in back-ups. Nieuwe barcodeproducten komen in de bibliotheek. Frisdrank, alcohol en zoetigheden hebben een keuze Geen. Fotokeuze ondersteunt galerij en camera. Wandelen kan met afstand en duur worden geschat; rustverbruik en geschat onderhoud staan apart. De app waarschuwt bij het verlaten van diverse geopende invoervensters en bewaart de vrije maaltijdinvoer bij tabwissels. Oefeningen zijn met suggesties toe te voegen; de analyse toont aantallen per groep.

- **vd-1.18.1**: in de productkiezer voor mealprep-ingrediënten kun je nu direct zoeken op productnaam, merk of barcode. De lijst filtert terwijl je typt en probeert de al ingevulde ingrediëntnaam meteen te vinden.
- **vd-1.18.0**: de dagelijkse eetknop heet nu duidelijker “Eten toevoegen”; minder gebruikte dagsecties en maaltijdbeheer klappen in, terwijl invoer direct bereikbaar blijft. Experimentresultaten tonen ja- en nee-dagen plus het aantal dagen met beschikbare metingen en leggen uit dat dit geen oorzakelijk bewijs is. Extra inzichten en bewaarde trainingsschema’s staan achter een inklapbare sectie. De service worker gebruikt gecachete appbestanden meteen en controleert bij paginanavigatie het netwerk op updates.

- **vd-1.17.1**: een back-up of import met gewicht "?" (niet gewogen) werd geweigerd met "weight bevat een waarde buiten het toegestane bereik". Die waarde wordt nu aanvaard; ongeldige gewichten (geen getal, < 20 of > 500 kg) worden nog steeds geweigerd. Halve scores voor stemming, energie en stress uit oudere dagboeken (bv. 6,5) worden afgerond naar boven (7) in plaats van de import te weigeren. Een maaltijd zonder tijd (lege tijd, zoals de app zelf bewaart bij "+" in het dagboek) liet het terugzetten van een back-up mislukken; dat werkt nu.
- **vd-1.17.0**: omtrekmetingen. Bij Gewicht zet je "Omtrekmetingen om de 2 weken" aan en kies je de meetdag (standaard zaterdag). Op die dag, 14 dagen na je vorige meting, staat op Vandaag de kaart "Tijd voor je omtrekmetingen"; gemist blijft ze staan tot je meet, en de volgende datum rekent vanaf de echte meetdatum. Invoer in cm met 1 decimaal: taille (navelhoogte), borst, bovenbeen, bovenarm en optioneel heupen en nek; leeg = niet gemeten, nooit 0. Geschiedenis met verschil t.o.v. de vorige meting, kleine trendgrafiek per omtrek in Inzicht en een tabel in het volledige rapport ("–" = niet gemeten). Bestaande gegevens en back-ups zonder omtrekmetingen blijven werken.
- **vd-1.16.1**: de knop onderaan het bord is altijd bruikbaar. Wat je bij Vrij of "Water in een gerecht" invulde maar nog niet op je bord zette, wordt bij Toevoegen/Klaar automatisch meegenomen.
- **vd-1.16.0**: adviezen en schema's nagekeken en uitgebreid. Nieuw: gewichtstrend via regressie (kg en % per week, verwachting per maand), geschat werkelijk verbruik uit gewicht + geregistreerde kcal, kcal-advies dat rekening houdt met je gewichtsverloop, eiwit per hoofdmaaltijd (≥ 25 g) en concrete eiwitvoorbeelden, weekrapport met "Wat veranderde" (beter / minder goed / neutraal). Schema's: concrete A/B-krachttrainingen per materiaal met sets, herhalingen, rust en progressieregel; loop-wandelopbouw met exacte intervallen; marathon met weekkilometers, afstanden per duurloop en concrete kwaliteitstrainingen per fase (fartlek → tempo → marathontempo), taper vanaf week 17. Fixes: eerste-maaltijdtijd kon ":60" tonen, activiteit zonder duur gaf "NaN min", niet-ingevulde lunch telde als overgeslagen, vergelijkingen vragen nu minstens 3 dagen per groep.
- **vd-1.15.0**: Stemming en gewoontes herschreven. Werkt vanaf 6 dagen; per factor een rangcorrelatie en een vergelijking rond je eigen mediaan (of 0 tegenover > 0), zodat ook een factor die zelden voorkomt iets zegt. Bovenaan "Wat valt op" met de sterkste verbanden (strenger bij weinig dagen), daaronder het verloop van stemming, een overzichtstabel van alle factoren voor stemming én energie, en een lijst van wat nog ontbreekt. Alcohol telt ook mee als "de dag ervoor".
- **send-reminders (23 okt 2026)**: pushmeldingen met hoge prioriteit (`urgency: high`) en 2 uur geldigheid in plaats van 2 minuten, plus `topic` per herinnering. Zonder die instellingen hield Android in Doze de melding vast en liet Google ze na 2 minuten vervallen. Deploy: `supabase functions deploy send-reminders --project-ref gbyausuldubxktdrwfux`.
- **vd-1.14.0**: rapporten voor 7, 14, 30 of 90 dagen, een gekozen maand of een eigen periode (tot 2 jaar). Bij lange periodes week- of maandgemiddelden. Gewicht als overzichtstabel (eerste/laatste, verschil, tempo per week, laagste/hoogste), grafiek met 7-daags gemiddelde en tabel per weging of per week/maand.
- **vd-1.13.0**: eten toevoegen werkt nu als een bord: je zet meerdere onderdelen samen (bv. boterham + surimi + kaas + soep, of een mealprep met extra kaas of saus) en kiest het moment, ook als snack. Bij een bestaande maaltijd kan je via "+ erbij" iets toevoegen. Water uit eten (soep, bouillon) kan je per onderdeel in ml aangeven of als "water in gerecht" toevoegen; dat telt mee bij het water van de dag. Uitnodigingsscherm toont de AI-uitleg weer correct.
- **vd-1.12.2**: versienummer in de app (Meer) bijgewerkt en cache-buster van alle gewijzigde scripts verhoogd, zodat toestellen de nieuwe bestanden zeker ophalen.
- **vd-1.12.1**: rapporten voor diëtist, psycholoog, sportcoach en huisarts met dagoverzicht, compacte maaltijdtabel (kcal en eiwit per maaltijd), trainingsschema voor de coach en stress; weeksamenvatting met gemiddelden en eiwit; gedeelde mealprep met alle voedingswaarden.
- **vd-1.12.0**: mealprep-restjes (deel gegeten, rest weggegooid; overgebleven porties weggooien) en betere etiketherkenning (tabel zoeken, uitsnijden, rechtzetten; AI eerst als er een API-sleutel is).
