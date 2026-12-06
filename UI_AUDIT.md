# UI- en invoeraudit

Status: 6 december 2026. De app is lokaal in Chromium getest met een lege testopslag; persoonlijke back-ups en productiegegevens zijn niet gebruikt.

## Hersteld

- Bij terugwerkend invullen verdwenen onbewaarde cijfers na een nicotinekeuze. Dagboekvelden blijven nu als concept beschikbaar bij hertekenen, supplementacties, navigatie en een paginavernieuwing binnen dezelfde browsersessie. Bewaren en verwijderen wissen het concept.
- Een geopende dag had geen directe datumkeuze. Vorige/volgende dag en een datumveld zijn toegevoegd; op mobiel blijven ze op één regel.
- De cijferuitleg stelde ten onrechte dat `?` in een numeriek veld kon. Leeg betekent nu expliciet onbekend.
- Check-ins konden alleen naar vandaag of gisteren springen. Een datumveld laat een eerdere dag kiezen; concepten blijven per check-in en datum behouden tijdens wisselen en een paginavernieuwing binnen dezelfde browsersessie.
- Een mislukte opslag kon in de check-in toch als bewaard worden gemeld. De succesmelding volgt nu alleen op een geslaagde opslag.
- Check-innotities hadden geen grens die overeenkwam met de dagboeknotitie. Beide accepteren maximaal 4000 tekens.
- Het activiteitvenster sloot vóór bevestigde opslag. Bij een opslagfout blijft het venster met ingevulde duur open; een volgende poging bewaart de activiteit één keer.
- Het maaltijdvenster sloot eveneens vóór bevestigde opslag. Bij een opslagfout blijven de bewerkte velden open voor een nieuwe poging.
- De nieuwe UI-teksten zijn vertaald voor Nederlands, Engels, Frans en Duits.

## Uitgevoerde controles

- In een browser: gewicht, slaap en notitie invullen voor een eerdere dag; Vape kiezen; supplementactie uitvoeren; van scherm wisselen; bewaren; herladen. De waarden bleven behouden.
- In een browser: een onbewaard dagboekconcept na herladen terugzien.
- In een browser: check-in met slaap, notitie en nicotine invullen; tussen twee eerdere datums wisselen; concept terugzien.
- In een browser: een onbewaarde check-in na herladen terugzien.
- In een browser: mealprepnaam, porties en ingrediëntgegevens blijven staan na het toevoegen van een ingrediënt.
- In een browser: een geforceerde opslagfout in het activiteitvenster, zowel vanuit een dag als vanuit een check-in, houdt de invoer open; opnieuw bewaren slaagt zonder dubbele activiteit.
- In een browser: een geforceerde opslagfout in de maaltijdbewerker houdt het venster open; opnieuw bewaren slaagt.
- In een browser: een check-innotitie van 4001 tekens wordt geweigerd.
- Breedtecheck op 320, 390 en 768 pixels voor dagboek en check-in: geen horizontale overflow.
- Via een lokale HTTP-server: 13 hoofdroutes (Vandaag, dagboek, dag, mealprep, inzicht, schema's, Meer, stemming, cyclus, bibliotheek, week, experimenten en rapport) renderen op 390 pixels zonder foutscherm of horizontale overflow.
- `node --check` voor gewijzigde JavaScriptbestanden en `git diff --check` vóór commits.

## Nog te onderzoeken

- Uitgebreide handmatige bediening op Android en iOS, inclusief toetsenbord en schermlezer, is nog niet uitgevoerd.
- Overige invoerschermen zoals mealprep, training en community verdienen een afzonderlijke interactieronde.

In de appcode en tekstbestanden zijn geen PMA-merkreferenties gevonden. De mapnaam buiten de repository is nog `PMA_Lifestyle`.
