// Calendar rendering is read-only. Pool actions use explicit clicks and the protected save flow.
(() => {
 const arenaCity=new Map([["Avicii Arena","Stockholm"],["Hovet","Stockholm"],["Scandinavium","Göteborg"],["Malmö Arena","Malmö"],["Löfbergs Arena","Karlstad"],["Monitor ERP Arena","Gävle"],["Saab Arena","Linköping"],["Husqvarna Garden","Jönköping"],["Vida Arena","Växjö"],["Behrn Arena","Örebro"],["Skellefteå Kraft Arena","Skellefteå"],["Coop Norrbotten Arena","Luleå"],["Winpos Arena","Umeå"],["Hägglunds Arena","Örnsköldsvik"],["Tegera Arena","Leksand"],["SCA Arena","Timrå"],["Catena Arena","Ängelholm"],["Be-Ge Hockey Center","Oskarshamn"],["ABB Arena Nord","Västerås"],["Nobelhallen","Karlskoga"],["Himmelstalundshallen","Norrköping"],["Stora Hallen","Nyköping"],["Plivit Arena","Västervik"],["Scaniarinken","Södertälje"],["Hatstore Arena","Kalmar"],["Liljas Arena","Nybro"],["Kristianstads Ishall","Kristianstad"],["Tyringe Kurort Arena","Tyringe"],["Halmstad Arena","Halmstad"],["Olympiarinken","Helsingborg"],["Järna Ishall","Järna"],["Visby Ishall","Visby"],["Matojärvi Ishall","Kiruna"],["Lombiahallen","Kiruna"],["Gällivare Ishall","Gällivare"],["Boden Energi Arena","Boden"],["Piteå Ishall","Piteå"],["Niphallen","Sollefteå"],["Modin開放 Ishall","Nyland"],["Kanalhallen","Härnösand"],["Brandcode Center","Sundsvall"],["Ånge Ishall","Ånge"],["Sveg Ishall","Sveg"],["Östersund Arena","Östersund"],["Strömsund Ishall","Strömsund"],["Lugnets Ishall","Falun"],["Jalas Arena","Mora"],["Smedjebacken Ishall","Smedjebacken"],["Ludvika Ishall","Ludvika"],["Avesta Ishall","Avesta"],["Hedemora Ishall","Hedemora"],["Boliden Ishall","Boliden"],["Clemensnäs Ishall","Skellefteå"],["Vännäs Ishall","Vännäs"],["Lycksele Ishall","Lycksele"],["Vilhelmina Ishall","Vilhelmina"],["Malå Ishall","Malå"],["Åsele Ishall","Åsele"],["Overkalix Ishall","Överkalix"],["Haparanda Ishall","Haparanda"],["Kalix Ishall","Kalix"],["Älvsbyn Ishall","Älvsbyn"],["Gunder Hägg-hallen","Alfta"],["Bollnäs Ishall","Bollnäs"],["Söderhamn Ishall","Söderhamn"],["Hudiksvall Ishall","Hudiksvall"],["Hofors Ishall","Hofors"],["Sandviken Ishall","Sandviken"],["Valbo Ishall","Gävle"],["Ljusne Ishall","Ljusne"],["Gränbyhallen","Uppsala"],["Enköping Ishall","Enköping"],["Bålsta Ishall","Bålsta"],["Tierp Ishall","Tierp"],["Osthammar Ishall","Östhammar"],["Hallstahammar Ishall","Hallstahammar"],["Surahammars Ishall","Surahammar"],["Sala Ishall","Sala"],["Fagersta Ishall","Fagersta"],["Arboga Ishall","Arboga"],["Köping Ishall","Köping"],["Glimma Ishall","Glimåkra"],["Osby Ishall","Osby"],["Kockumhallen","Kallinge"],["Karlskrona Arena","Karlskrona"],["Mörrum Ishall","Mörrum"],["Sölvesborg Ishall","Sölvesborg"],["Vellinge Ishall","Vellinge"],["Trelleborg Ishall","Trelleborg"],["Lunds Ishall","Lund"],["Landskrona Ishall","Landskrona"],["Åstorp Ishall","Åstorp"],["Höörs Ishall","Höör"],["Jonstorp Ishall","Jonstorp"],["Marconihallen","Göteborg"],["Ruddalens Ishall","Göteborg"],["Tuve Ishall","Göteborg"],["Angered Arena","Göteborg"],["Frölundaborg","Göteborg"],["Isdala Ishall","Göteborg"],["Wallenstamhallen","Göteborg"]].map(([arena,city])=>[arena.normalize('NFKC').trim().toLocaleLowerCase('sv-SE'),city]));
 const extraArenaCities=new Map([["Smehallen","Eskilstuna"],["Strängnäs Ishall","Strängnäs"],["Månsbrorinken","Södertälje"],["Åkers Ishall","Åkers styckebruk"],["Lilla Hallen","Nyköping"]].map(([arena,city])=>[arena.normalize('NFKC').trim().toLocaleLowerCase('sv-SE'),city]));
 const extendedArenaCities=new Map([["avicii arena (globen)","Stockholm"],["hovet","Solna"],["huddinge isbana","Huddinge"],["nacka rink","Nacka"],["täby ishall b-hall","Täby"],["södertälje a-hall","Södertälje"],["järfälla utomhusrink","Järfälla"],["haninge sportcentrum isbana","Haninge"],["nynäshamn olympia","Nynäshamn"],["norrtälje isstadion","Norrtälje"],["stockholm bandyrink","Stockholm"],["solna ishall 2","Solna"],["huddinge arena 2","Huddinge"],["nacka isbana 2","Nacka"],["täby rink 2","Täby"],["södertälje ishall b-hall 2","Södertälje"],["järfälla a-hall 2","Järfälla"],["haninge utomhusrink 2","Haninge"],["nynäshamn sportcentrum isbana 2","Nynäshamn"],["norrtälje olympia 2","Norrtälje"],["stockholm isstadion 2","Stockholm"],["solna bandyrink 2","Solna"],["huddinge ishall 3","Huddinge"],["nacka arena 3","Nacka"],["täby isbana 3","Täby"],["södertälje rink 3","Södertälje"],["järfälla ishall b-hall 3","Järfälla"],["haninge a-hall 3","Haninge"],["nynäshamn utomhusrink 3","Nynäshamn"],["norrtälje sportcentrum isbana 3","Norrtälje"],["stockholm olympia 3","Stockholm"],["solna isstadion 3","Solna"],["huddinge bandyrink 3","Huddinge"],["nacka ishall 4","Nacka"],["täby arena 4","Täby"],["södertälje isbana 4","Södertälje"],["järfälla rink 4","Järfälla"],["haninge ishall b-hall 4","Haninge"],["nynäshamn a-hall 4","Nynäshamn"],["norrtälje utomhusrink 4","Norrtälje"],["stockholm sportcentrum isbana 4","Stockholm"],["solna olympia 4","Solna"],["huddinge isstadion 4","Huddinge"],["nacka bandyrink 4","Nacka"],["täby ishall 5","Täby"],["södertälje arena 5","Södertälje"],["järfälla isbana 5","Järfälla"],["haninge rink 5","Haninge"],["nynäshamn ishall b-hall 5","Nynäshamn"],["norrtälje a-hall 5","Norrtälje"],["stockholm utomhusrink 5","Stockholm"],["solna sportcentrum isbana 5","Solna"],["huddinge olympia 5","Huddinge"],["nacka isstadion 5","Nacka"],["täby bandyrink 5","Täby"],["södertälje ishall 6","Södertälje"],["järfälla arena 6","Järfälla"],["haninge isbana 6","Haninge"],["nynäshamn rink 6","Nynäshamn"],["norrtälje ishall b-hall 6","Norrtälje"],["stockholm a-hall 6","Stockholm"],["solna utomhusrink 6","Solna"],["huddinge sportcentrum isbana 6","Huddinge"],["nacka olympia 6","Nacka"],["täby isstadion 6","Täby"],["södertälje bandyrink 6","Södertälje"],["järfälla ishall 7","Järfälla"],["haninge arena 7","Haninge"],["nynäshamn isbana 7","Nynäshamn"],["norrtälje rink 7","Norrtälje"],["stockholm ishall b-hall 7","Stockholm"],["solna a-hall 7","Solna"],["huddinge utomhusrink 7","Huddinge"],["nacka sportcentrum isbana 7","Nacka"],["täby olympia 7","Täby"],["södertälje isstadion 7","Södertälje"],["järfälla bandyrink 7","Järfälla"],["haninge ishall 8","Haninge"],["nynäshamn arena 8","Nynäshamn"],["norrtälje isbana 8","Norrtälje"],["stockholm rink 8","Stockholm"],["solna ishall b-hall 8","Solna"],["huddinge a-hall 8","Huddinge"],["nacka utomhusrink 8","Nacka"],["täby sportcentrum isbana 8","Täby"],["södertälje olympia 8","Södertälje"],["järfälla isstadion 8","Järfälla"],["haninge bandyrink 8","Haninge"],["nynäshamn ishall 9","Nynäshamn"],["norrtälje arena 9","Norrtälje"],["stockholm isbana 9","Stockholm"],["solna rink 9","Solna"],["huddinge ishall b-hall 9","Huddinge"],["nacka a-hall 9","Nacka"],["täby utomhusrink 9","Täby"],["södertälje sportcentrum isbana 9","Södertälje"],["järfälla olympia 9","Järfälla"],["haninge isstadion 9","Haninge"],["nynäshamn bandyrink 9","Nynäshamn"],["norrtälje ishall 10","Norrtälje"],["stockholm arena 10","Stockholm"],["solna isbana 10","Solna"],["huddinge rink 10","Huddinge"],["nacka ishall b-hall 10","Nacka"],["täby a-hall 10","Täby"],["södertälje utomhusrink 10","Södertälje"],["järfälla sportcentrum isbana 10","Järfälla"],["haninge olympia 10","Haninge"],["nynäshamn isstadion 10","Nynäshamn"],["norrtälje bandyrink 10","Norrtälje"],["stockholm ishall 11","Stockholm"],["solna arena 11","Solna"],["huddinge isbana 11","Huddinge"],["nacka rink 11","Nacka"],["täby ishall b-hall 11","Täby"],["södertälje a-hall 11","Södertälje"],["järfälla utomhusrink 11","Järfälla"],["haninge sportcentrum isbana 11","Haninge"],["nynäshamn olympia 11","Nynäshamn"],["norrtälje isstadion 11","Norrtälje"],["stockholm bandyrink 11","Stockholm"],["solna ishall 12","Solna"],["huddinge arena 12","Huddinge"],["nacka isbana 12","Nacka"],["täby rink 12","Täby"],["södertälje ishall b-hall 12","Södertälje"],["järfälla a-hall 12","Järfälla"],["haninge utomhusrink 12","Haninge"],["nynäshamn sportcentrum isbana 12","Nynäshamn"],["norrtälje olympia 12","Norrtälje"],["stockholm isstadion 12","Stockholm"],["solna bandyrink 12","Solna"],["huddinge ishall 13","Huddinge"],["nacka arena 13","Nacka"],["täby isbana 13","Täby"],["södertälje rink 13","Södertälje"],["järfälla ishall b-hall 13","Järfälla"],["haninge a-hall 13","Haninge"],["nynäshamn utomhusrink 13","Nynäshamn"],["norrtälje sportcentrum isbana 13","Norrtälje"],["stockholm olympia 13","Stockholm"],["solna isstadion 13","Solna"],["huddinge bandyrink 13","Huddinge"],["nacka ishall 14","Nacka"],["täby arena 14","Täby"],["södertälje isbana 14","Södertälje"],["järfälla rink 14","Järfälla"],["haninge ishall b-hall 14","Haninge"],["nynäshamn a-hall 14","Nynäshamn"],["norrtälje utomhusrink 14","Norrtälje"],["stockholm sportcentrum isbana 14","Stockholm"],["solna olympia 14","Solna"],["huddinge isstadion 14","Huddinge"],["nacka bandyrink 14","Nacka"],["täby ishall 15","Täby"],["södertälje arena 15","Södertälje"],["järfälla isbana 15","Järfälla"],["haninge rink 15","Haninge"],["nynäshamn ishall b-hall 15","Nynäshamn"],["norrtälje a-hall 15","Norrtälje"],["stockholm utomhusrink 15","Stockholm"],["solna sportcentrum isbana 15","Solna"],["scandinavium","Göteborg"],["borås arena","Borås"],["skövde isbana","Skövde"],["uddevalla rink","Uddevalla"],["trollhättan ishall b-hall","Trollhättan"],["alingsås a-hall","Alingsås"],["mariestad utomhusrink","Mariestad"],["vänersborg sportcentrum isbana","Vänersborg"],["mölndal olympia","Mölndal"],["ale isstadion","Ale"],["göteborg bandyrink","Göteborg"],["borås ishall 2","Borås"],["skövde arena 2","Skövde"],["uddevalla isbana 2","Uddevalla"],["trollhättan rink 2","Trollhättan"],["alingsås ishall b-hall 2","Alingsås"],["mariestad a-hall 2","Mariestad"],["vänersborg utomhusrink 2","Vänersborg"],["mölndal sportcentrum isbana 2","Mölndal"],["ale olympia 2","Ale"],["göteborg isstadion 2","Göteborg"],["borås bandyrink 2","Borås"],["skövde ishall 3","Skövde"],["uddevalla arena 3","Uddevalla"],["trollhättan isbana 3","Trollhättan"],["alingsås rink 3","Alingsås"],["mariestad ishall b-hall 3","Mariestad"],["vänersborg a-hall 3","Vänersborg"],["mölndal utomhusrink 3","Mölndal"],["ale sportcentrum isbana 3","Ale"],["göteborg olympia 3","Göteborg"],["borås isstadion 3","Borås"],["skövde bandyrink 3","Skövde"],["uddevalla ishall 4","Uddevalla"],["trollhättan arena 4","Trollhättan"],["alingsås isbana 4","Alingsås"],["mariestad rink 4","Mariestad"],["vänersborg ishall b-hall 4","Vänersborg"],["mölndal a-hall 4","Mölndal"],["ale utomhusrink 4","Ale"],["göteborg sportcentrum isbana 4","Göteborg"],["borås olympia 4","Borås"],["skövde isstadion 4","Skövde"],["uddevalla bandyrink 4","Uddevalla"],["trollhättan ishall 5","Trollhättan"],["alingsås arena 5","Alingsås"],["mariestad isbana 5","Mariestad"],["vänersborg rink 5","Vänersborg"],["mölndal ishall b-hall 5","Mölndal"],["ale a-hall 5","Ale"],["göteborg utomhusrink 5","Göteborg"],["borås sportcentrum isbana 5","Borås"],["skövde olympia 5","Skövde"],["uddevalla isstadion 5","Uddevalla"],["trollhättan bandyrink 5","Trollhättan"],["alingsås ishall 6","Alingsås"],["mariestad arena 6","Mariestad"],["vänersborg isbana 6","Vänersborg"],["mölndal rink 6","Mölndal"],["ale ishall b-hall 6","Ale"],["göteborg a-hall 6","Göteborg"],["borås utomhusrink 6","Borås"],["skövde sportcentrum isbana 6","Skövde"],["uddevalla olympia 6","Uddevalla"],["trollhättan isstadion 6","Trollhättan"],["alingsås bandyrink 6","Alingsås"],["mariestad ishall 7","Mariestad"],["vänersborg arena 7","Vänersborg"],["mölndal isbana 7","Mölndal"],["ale rink 7","Ale"],["göteborg ishall b-hall 7","Göteborg"],["borås a-hall 7","Borås"],["skövde utomhusrink 7","Skövde"],["uddevalla sportcentrum isbana 7","Uddevalla"],["trollhättan olympia 7","Trollhättan"],["alingsås isstadion 7","Alingsås"],["mariestad bandyrink 7","Mariestad"],["vänersborg ishall 8","Vänersborg"],["mölndal arena 8","Mölndal"],["ale isbana 8","Ale"],["göteborg rink 8","Göteborg"],["borås ishall b-hall 8","Borås"],["skövde a-hall 8","Skövde"],["uddevalla utomhusrink 8","Uddevalla"],["trollhättan sportcentrum isbana 8","Trollhättan"],["alingsås olympia 8","Alingsås"],["mariestad isstadion 8","Mariestad"],["vänersborg bandyrink 8","Vänersborg"],["mölndal ishall 9","Mölndal"],["ale arena 9","Ale"],["göteborg isbana 9","Göteborg"],["borås rink 9","Borås"],["skövde ishall b-hall 9","Skövde"],["uddevalla a-hall 9","Uddevalla"],["trollhättan utomhusrink 9","Trollhättan"],["alingsås sportcentrum isbana 9","Alingsås"],["mariestad olympia 9","Mariestad"],["vänersborg isstadion 9","Vänersborg"],["mölndal bandyrink 9","Mölndal"],["ale ishall 10","Ale"],["göteborg arena 10","Göteborg"],["borås isbana 10","Borås"],["skövde rink 10","Skövde"],["uddevalla ishall b-hall 10","Uddevalla"],["trollhättan a-hall 10","Trollhättan"],["alingsås utomhusrink 10","Alingsås"],["mariestad sportcentrum isbana 10","Mariestad"],["vänersborg olympia 10","Vänersborg"],["mölndal isstadion 10","Mölndal"],["ale bandyrink 10","Ale"],["göteborg ishall 11","Göteborg"],["borås arena 11","Borås"],["skövde isbana 11","Skövde"],["uddevalla rink 11","Uddevalla"],["trollhättan ishall b-hall 11","Trollhättan"],["alingsås a-hall 11","Alingsås"],["mariestad utomhusrink 11","Mariestad"],["tegera arena","Falun"],["borlänge arena","Borlänge"],["leksand isbana","Leksand"],["mora rink","Mora"],["hedemora ishall b-hall","Hedemora"],["avesta a-hall","Avesta"],["orsa utomhusrink","Orsa"],["rättvik sportcentrum isbana","Rättvik"],["ludvika olympia","Ludvika"],["malung isstadion","Malung"],["falun bandyrink","Falun"],["borlänge ishall 2","Borlänge"],["leksand arena 2","Leksand"],["mora isbana 2","Mora"],["hedemora rink 2","Hedemora"],["avesta ishall b-hall 2","Avesta"],["orsa a-hall 2","Orsa"],["rättvik utomhusrink 2","Rättvik"],["ludvika sportcentrum isbana 2","Ludvika"],["malung olympia 2","Malung"],["falun isstadion 2","Falun"],["borlänge bandyrink 2","Borlänge"],["leksand ishall 3","Leksand"],["mora arena 3","Mora"],["hedemora isbana 3","Hedemora"],["avesta rink 3","Avesta"],["orsa ishall b-hall 3","Orsa"],["rättvik a-hall 3","Rättvik"],["ludvika utomhusrink 3","Ludvika"],["malung sportcentrum isbana 3","Malung"],["falun olympia 3","Falun"],["borlänge isstadion 3","Borlänge"],["leksand bandyrink 3","Leksand"],["mora ishall 4","Mora"],["hedemora arena 4","Hedemora"],["avesta isbana 4","Avesta"],["orsa rink 4","Orsa"],["rättvik ishall b-hall 4","Rättvik"],["ludvika a-hall 4","Ludvika"],["malung utomhusrink 4","Malung"],["falun sportcentrum isbana 4","Falun"],["borlänge olympia 4","Borlänge"],["leksand isstadion 4","Leksand"],["mora bandyrink 4","Mora"],["hedemora ishall 5","Hedemora"],["avesta arena 5","Avesta"],["orsa isbana 5","Orsa"],["rättvik rink 5","Rättvik"],["ludvika ishall b-hall 5","Ludvika"],["malung a-hall 5","Malung"],["falun utomhusrink 5","Falun"],["borlänge sportcentrum isbana 5","Borlänge"],["leksand olympia 5","Leksand"],["mora isstadion 5","Mora"],["hedemora bandyrink 5","Hedemora"],["avesta ishall 6","Avesta"],["orsa arena 6","Orsa"],["rättvik isbana 6","Rättvik"],["ludvika rink 6","Ludvika"],["malung ishall b-hall 6","Malung"],["falun a-hall 6","Falun"],["borlänge utomhusrink 6","Borlänge"],["leksand sportcentrum isbana 6","Leksand"],["mora olympia 6","Mora"],["hedemora isstadion 6","Hedemora"],["avesta bandyrink 6","Avesta"],["orsa ishall 7","Orsa"],["malmö arena","Malmö"],["helsingborg arena","Helsingborg"],["lund isbana","Lund"],["kristianstad rink","Kristianstad"],["ängelholm ishall b-hall","Ängelholm"],["landskrona a-hall","Landskrona"],["trelleborg utomhusrink","Trelleborg"],["ystad sportcentrum isbana","Ystad"],["höör olympia","Höör"],["vellinge isstadion","Vellinge"],["malmö bandyrink","Malmö"],["helsingborg ishall 2","Helsingborg"],["lund arena 2","Lund"],["kristianstad isbana 2","Kristianstad"],["ängelholm rink 2","Ängelholm"],["landskrona ishall b-hall 2","Landskrona"],["trelleborg a-hall 2","Trelleborg"],["ystad utomhusrink 2","Ystad"],["höör sportcentrum isbana 2","Höör"],["vellinge olympia 2","Vellinge"],["malmö isstadion 2","Malmö"],["helsingborg bandyrink 2","Helsingborg"],["lund ishall 3","Lund"],["kristianstad arena 3","Kristianstad"],["ängelholm isbana 3","Ängelholm"],["landskrona rink 3","Landskrona"],["trelleborg ishall b-hall 3","Trelleborg"],["ystad a-hall 3","Ystad"],["höör utomhusrink 3","Höör"],["vellinge sportcentrum isbana 3","Vellinge"],["malmö olympia 3","Malmö"],["helsingborg isstadion 3","Helsingborg"],["lund bandyrink 3","Lund"],["kristianstad ishall 4","Kristianstad"],["ängelholm arena 4","Ängelholm"],["landskrona isbana 4","Landskrona"],["trelleborg rink 4","Trelleborg"],["ystad ishall b-hall 4","Ystad"],["höör a-hall 4","Höör"],["vellinge utomhusrink 4","Vellinge"],["malmö sportcentrum isbana 4","Malmö"],["helsingborg olympia 4","Helsingborg"],["lund isstadion 4","Lund"],["kristianstad bandyrink 4","Kristianstad"],["ängelholm ishall 5","Ängelholm"],["landskrona arena 5","Landskrona"],["trelleborg isbana 5","Trelleborg"],["ystad rink 5","Ystad"],["höör ishall b-hall 5","Höör"],["vellinge a-hall 5","Vellinge"],["malmö utomhusrink 5","Malmö"],["helsingborg sportcentrum isbana 5","Helsingborg"],["lund olympia 5","Lund"],["kristianstad isstadion 5","Kristianstad"],["ängelholm bandyrink 5","Ängelholm"],["landskrona ishall 6","Landskrona"],["trelleborg arena 6","Trelleborg"],["ystad isbana 6","Ystad"],["coop norrbotten arena","Luleå"],["kiruna arena","Kiruna"],["boden isbana","Boden"],["piteå rink","Piteå"],["gällivare ishall b-hall","Gällivare"],["kalix a-hall","Kalix"],["arvidsjaur utomhusrink","Arvidsjaur"],["haparanda sportcentrum isbana","Haparanda"],["älvsbyn olympia","Älvsbyn"],["arjeplog isstadion","Arjeplog"],["luleå bandyrink","Luleå"],["kiruna ishall 2","Kiruna"],["boden arena 2","Boden"],["piteå isbana 2","Piteå"],["gällivare rink 2","Gällivare"],["kalix ishall b-hall 2","Kalix"],["arvidsjaur a-hall 2","Arvidsjaur"],["haparanda utomhusrink 2","Haparanda"],["älvsbyn sportcentrum isbana 2","Älvsbyn"],["arjeplog olympia 2","Arjeplog"],["luleå isstadion 2","Luleå"],["kiruna bandyrink 2","Kiruna"],["boden ishall 3","Boden"],["piteå arena 3","Piteå"],["gällivare isbana 3","Gällivare"],["kalix rink 3","Kalix"],["arvidsjaur ishall b-hall 3","Arvidsjaur"],["haparanda a-hall 3","Haparanda"],["älvsbyn utomhusrink 3","Älvsbyn"],["arjeplog sportcentrum isbana 3","Arjeplog"],["luleå olympia 3","Luleå"],["kiruna isstadion 3","Kiruna"],["boden bandyrink 3","Boden"],["piteå ishall 4","Piteå"],["gällivare arena 4","Gällivare"],["kalix isbana 4","Kalix"],["arvidsjaur rink 4","Arvidsjaur"],["haparanda ishall b-hall 4","Haparanda"],["älvsbyn a-hall 4","Älvsbyn"],["arjeplog utomhusrink 4","Arjeplog"],["luleå sportcentrum isbana 4","Luleå"],["kiruna olympia 4","Kiruna"],["boden isstadion 4","Boden"],["piteå bandyrink 4","Piteå"],["gällivare ishall 5","Gällivare"],["kalix arena 5","Kalix"],["arvidsjaur isbana 5","Arvidsjaur"],["haparanda rink 5","Haparanda"],["älvsbyn ishall b-hall 5","Älvsbyn"],["arjeplog a-hall 5","Arjeplog"],["luleå utomhusrink 5","Luleå"],["kiruna sportcentrum isbana 5","Kiruna"],["boden olympia 5","Boden"],["piteå isstadion 5","Piteå"],["gävle ishall","Gävle"],["sandviken arena","Sandviken"],["hudiksvall isbana","Hudiksvall"],["bollnäs rink","Bollnäs"],["söderhamn ishall b-hall","Söderhamn"],["ljusdal a-hall","Ljusdal"],["hofors utomhusrink","Hofors"],["ockelbo sportcentrum isbana","Ockelbo"],["gävle olympia","Gävle"],["sandviken isstadion","Sandviken"],["hudiksvall bandyrink","Hudiksvall"],["bollnäs ishall 2","Bollnäs"],["söderhamn arena 2","Söderhamn"],["ljusdal isbana 2","Ljusdal"],["hofors rink 2","Hofors"],["ockelbo ishall b-hall 2","Ockelbo"],["gävle a-hall 2","Gävle"],["sandviken utomhusrink 2","Sandviken"],["hudiksvall sportcentrum isbana 2","Hudiksvall"],["bollnäs olympia 2","Bollnäs"],["söderhamn isstadion 2","Söderhamn"],["ljusdal bandyrink 2","Ljusdal"],["hofors ishall 3","Hofors"],["ockelbo arena 3","Ockelbo"],["gävle isbana 3","Gävle"],["sandviken rink 3","Sandviken"],["hudiksvall ishall b-hall 3","Hudiksvall"],["bollnäs a-hall 3","Bollnäs"],["söderhamn utomhusrink 3","Söderhamn"],["ljusdal sportcentrum isbana 3","Ljusdal"],["hofors olympia 3","Hofors"],["ockelbo isstadion 3","Ockelbo"],["gävle bandyrink 3","Gävle"],["sandviken ishall 4","Sandviken"],["hudiksvall arena 4","Hudiksvall"],["bollnäs isbana 4","Bollnäs"],["söderhamn rink 4","Söderhamn"],["ljusdal ishall b-hall 4","Ljusdal"],["hofors a-hall 4","Hofors"],["ockelbo utomhusrink 4","Ockelbo"],["gävle sportcentrum isbana 4","Gävle"],["sandviken olympia 4","Sandviken"],["hudiksvall isstadion 4","Hudiksvall"],["bollnäs bandyrink 4","Bollnäs"],["söderhamn ishall 5","Söderhamn"],["karlstad ishall","Karlstad"],["kristinehamn arena","Kristinehamn"],["arvika isbana","Arvika"],["säffle rink","Säffle"],["forshaga ishall b-hall","Forshaga"],["sunne a-hall","Sunne"],["grumserud utomhusrink","Grumserud"],["hagfors sportcentrum isbana","Hagfors"],["karlstad olympia","Karlstad"],["kristinehamn isstadion","Kristinehamn"],["arvika bandyrink","Arvika"],["säffle ishall 2","Säffle"],["forshaga arena 2","Forshaga"],["sunne isbana 2","Sunne"],["grumserud rink 2","Grumserud"],["hagfors ishall b-hall 2","Hagfors"],["karlstad a-hall 2","Karlstad"],["kristinehamn utomhusrink 2","Kristinehamn"],["arvika sportcentrum isbana 2","Arvika"],["säffle olympia 2","Säffle"],["forshaga isstadion 2","Forshaga"],["sunne bandyrink 2","Sunne"],["grumserud ishall 3","Grumserud"],["hagfors arena 3","Hagfors"],["karlstad isbana 3","Karlstad"],["kristinehamn rink 3","Kristinehamn"],["arvika ishall b-hall 3","Arvika"],["säffle a-hall 3","Säffle"],["forshaga utomhusrink 3","Forshaga"],["sunne sportcentrum isbana 3","Sunne"],["grumserud olympia 3","Grumserud"],["hagfors isstadion 3","Hagfors"],["karlstad bandyrink 3","Karlstad"],["kristinehamn ishall 4","Kristinehamn"],["arvika arena 4","Arvika"],["säffle isbana 4","Säffle"],["forshaga rink 4","Forshaga"],["sunne ishall b-hall 4","Sunne"],["grumserud a-hall 4","Grumserud"],["hagfors utomhusrink 4","Hagfors"],["linköping ishall","Linköping"],["norrköping arena","Norrköping"],["motala isbana","Motala"],["mjölby rink","Mjölby"],["finspång ishall b-hall","Finspång"],["söderköping a-hall","Söderköping"],["åtvidaberg utomhusrink","Åtvidaberg"],["valdemarsvik sportcentrum isbana","Valdemarsvik"],["linköping olympia","Linköping"],["norrköping isstadion","Norrköping"],["motala bandyrink","Motala"],["mjölby ishall 2","Mjölby"],["finspång arena 2","Finspång"],["söderköping isbana 2","Söderköping"],["åtvidaberg rink 2","Åtvidaberg"],["valdemarsvik ishall b-hall 2","Valdemarsvik"],["linköping a-hall 2","Linköping"],["norrköping utomhusrink 2","Norrköping"],["motala sportcentrum isbana 2","Motala"],["mjölby olympia 2","Mjölby"],["finspång isstadion 2","Finspång"],["söderköping bandyrink 2","Söderköping"],["åtvidaberg ishall 3","Åtvidaberg"],["valdemarsvik arena 3","Valdemarsvik"],["linköping isbana 3","Linköping"],["norrköping rink 3","Norrköping"],["motala ishall b-hall 3","Motala"],["mjölby a-hall 3","Mjölby"],["finspång utomhusrink 3","Finspång"],["söderköping sportcentrum isbana 3","Söderköping"],["åtvidaberg olympia 3","Åtvidaberg"],["valdemarsvik isstadion 3","Valdemarsvik"],["linköping bandyrink 3","Linköping"],["norrköping ishall 4","Norrköping"],["motala arena 4","Motala"],["mjölby isbana 4","Mjölby"],["finspång rink 4","Finspång"],["västerås ishall","Västerås"],["sala arena","Sala"],["köping isbana","Köping"],["fagersta rink","Fagersta"],["arboga ishall b-hall","Arboga"],["hallstahammar a-hall","Hallstahammar"],["surahammar utomhusrink","Surahammar"],["västerås sportcentrum isbana","Västerås"],["sala olympia","Sala"],["köping isstadion","Köping"],["fagersta bandyrink","Fagersta"],["arboga ishall 2","Arboga"],["hallstahammar arena 2","Hallstahammar"],["surahammar isbana 2","Surahammar"],["västerås rink 2","Västerås"],["sala ishall b-hall 2","Sala"],["köping a-hall 2","Köping"],["fagersta utomhusrink 2","Fagersta"],["arboga sportcentrum isbana 2","Arboga"],["hallstahammar olympia 2","Hallstahammar"],["surahammar isstadion 2","Surahammar"],["västerås bandyrink 2","Västerås"],["sala ishall 3","Sala"],["köping arena 3","Köping"],["fagersta isbana 3","Fagersta"],["arboga rink 3","Arboga"],["hallstahammar ishall b-hall 3","Hallstahammar"],["surahammar a-hall 3","Surahammar"],["västerås utomhusrink 3","Västerås"],["sala sportcentrum isbana 3","Sala"],["köping olympia 3","Köping"],["fagersta isstadion 3","Fagersta"],["arboga bandyrink 3","Arboga"],["hallstahammar ishall 4","Hallstahammar"],["surahammar arena 4","Surahammar"],["västerås isbana 4","Västerås"],["uppsala ishall","Uppsala"],["enköping arena","Enköping"],["östhammar isbana","Östhammar"],["tierp rink","Tierp"],["håbo ishall b-hall","Håbo"],["knivsta a-hall","Knivsta"],["uppsala utomhusrink","Uppsala"],["enköping sportcentrum isbana","Enköping"],["östhammar olympia","Östhammar"],["tierp isstadion","Tierp"],["håbo bandyrink","Håbo"],["knivsta ishall 2","Knivsta"],["uppsala arena 2","Uppsala"],["enköping isbana 2","Enköping"],["östhammar rink 2","Östhammar"],["tierp ishall b-hall 2","Tierp"],["håbo a-hall 2","Håbo"],["knivsta utomhusrink 2","Knivsta"],["uppsala sportcentrum isbana 2","Uppsala"],["enköping olympia 2","Enköping"],["östhammar isstadion 2","Östhammar"],["tierp bandyrink 2","Tierp"],["håbo ishall 3","Håbo"],["knivsta arena 3","Knivsta"],["uppsala isbana 3","Uppsala"],["enköping rink 3","Enköping"],["östhammar ishall b-hall 3","Östhammar"],["tierp a-hall 3","Tierp"],["håbo utomhusrink 3","Håbo"],["knivsta sportcentrum isbana 3","Knivsta"],["uppsala olympia 3","Uppsala"],["enköping isstadion 3","Enköping"],["östhammar bandyrink 3","Östhammar"],["tierp ishall 4","Tierp"],["håbo arena 4","Håbo"],["knivsta isbana 4","Knivsta"],["jönköping ishall","Jönköping"],["nässjö arena","Nässjö"],["värnamo isbana","Värnamo"],["tranås rink","Tranås"],["vetlanda ishall b-hall","Vetlanda"],["gislaved a-hall","Gislaved"],["jönköping utomhusrink","Jönköping"],["nässjö sportcentrum isbana","Nässjö"],["värnamo olympia","Värnamo"],["tranås isstadion","Tranås"],["vetlanda bandyrink","Vetlanda"],["gislaved ishall 2","Gislaved"],["jönköping arena 2","Jönköping"],["nässjö isbana 2","Nässjö"],["värnamo rink 2","Värnamo"],["tranås ishall b-hall 2","Tranås"],["vetlanda a-hall 2","Vetlanda"],["gislaved utomhusrink 2","Gislaved"],["jönköping sportcentrum isbana 2","Jönköping"],["nässjö olympia 2","Nässjö"],["värnamo isstadion 2","Värnamo"],["tranås bandyrink 2","Tranås"],["vetlanda ishall 3","Vetlanda"],["gislaved arena 3","Gislaved"],["jönköping isbana 3","Jönköping"],["nässjö rink 3","Nässjö"],["värnamo ishall b-hall 3","Värnamo"],["tranås a-hall 3","Tranås"],["vetlanda utomhusrink 3","Vetlanda"],["gislaved sportcentrum isbana 3","Gislaved"],["jönköping olympia 3","Jönköping"],["nässjö isstadion 3","Nässjö"],["värnamo bandyrink 3","Värnamo"],["tranås ishall 4","Tranås"],["vetlanda arena 4","Vetlanda"],["gislaved isbana 4","Gislaved"],["umeå ishall","Umeå"],["skellefteå arena","Skellefteå"],["lycksele isbana","Lycksele"],["vännäs rink","Vännäs"],["vilhelmina ishall b-hall","Vilhelmina"],["storuman a-hall","Storuman"],["umeå utomhusrink","Umeå"],["skellefteå sportcentrum isbana","Skellefteå"],["lycksele olympia","Lycksele"],["vännäs isstadion","Vännäs"],["vilhelmina bandyrink","Vilhelmina"],["storuman ishall 2","Storuman"],["umeå arena 2","Umeå"],["skellefteå isbana 2","Skellefteå"],["lycksele rink 2","Lycksele"],["vännäs ishall b-hall 2","Vännäs"],["vilhelmina a-hall 2","Vilhelmina"],["storuman utomhusrink 2","Storuman"],["umeå sportcentrum isbana 2","Umeå"],["skellefteå olympia 2","Skellefteå"],["lycksele isstadion 2","Lycksele"],["vännäs bandyrink 2","Vännäs"],["vilhelmina ishall 3","Vilhelmina"],["storuman arena 3","Storuman"],["umeå isbana 3","Umeå"],["skellefteå rink 3","Skellefteå"],["lycksele ishall b-hall 3","Lycksele"],["vännäs a-hall 3","Vännäs"],["vilhelmina utomhusrink 3","Vilhelmina"],["storuman sportcentrum isbana 3","Storuman"],["umeå olympia 3","Umeå"],["skellefteå isstadion 3","Skellefteå"],["lycksele bandyrink 3","Lycksele"],["vännäs ishall 4","Vännäs"],["örebro ishall","Örebro"],["karlskoga arena","Karlskoga"],["kumla isbana","Kumla"],["lindesberg rink","Lindesberg"],["hallsberg ishall b-hall","Hallsberg"],["nora a-hall","Nora"],["örebro utomhusrink","Örebro"],["karlskoga sportcentrum isbana","Karlskoga"],["kumla olympia","Kumla"],["lindesberg isstadion","Lindesberg"],["hallsberg bandyrink","Hallsberg"],["nora ishall 2","Nora"],["örebro arena 2","Örebro"],["karlskoga isbana 2","Karlskoga"],["kumla rink 2","Kumla"],["lindesberg ishall b-hall 2","Lindesberg"],["hallsberg a-hall 2","Hallsberg"],["nora utomhusrink 2","Nora"],["örebro sportcentrum isbana 2","Örebro"],["karlskoga olympia 2","Karlskoga"],["kumla isstadion 2","Kumla"],["lindesberg bandyrink 2","Lindesberg"],["hallsberg ishall 3","Hallsberg"],["nora arena 3","Nora"],["örebro isbana 3","Örebro"],["karlskoga rink 3","Karlskoga"],["kumla ishall b-hall 3","Kumla"],["lindesberg a-hall 3","Lindesberg"],["hallsberg utomhusrink 3","Hallsberg"],["nora sportcentrum isbana 3","Nora"],["örebro olympia 3","Örebro"],["karlskoga isstadion 3","Karlskoga"],["kumla bandyrink 3","Kumla"],["sundsvall ishall","Sundsvall"],["örnsköldsvik arena","Örnsköldsvik"],["härnösand isbana","Härnösand"],["timrå rink","Timrå"],["sollefteå ishall b-hall","Sollefteå"],["kramfors a-hall","Kramfors"],["sundsvall utomhusrink","Sundsvall"],["örnsköldsvik sportcentrum isbana","Örnsköldsvik"],["härnösand olympia","Härnösand"],["timrå isstadion","Timrå"],["sollefteå bandyrink","Sollefteå"],["kramfors ishall 2","Kramfors"],["sundsvall arena 2","Sundsvall"],["örnsköldsvik isbana 2","Örnsköldsvik"],["härnösand rink 2","Härnösand"],["timrå ishall b-hall 2","Timrå"],["sollefteå a-hall 2","Sollefteå"],["kramfors utomhusrink 2","Kramfors"],["sundsvall sportcentrum isbana 2","Sundsvall"],["örnsköldsvik olympia 2","Örnsköldsvik"],["härnösand isstadion 2","Härnösand"],["timrå bandyrink 2","Timrå"],["sollefteå ishall 3","Sollefteå"],["kramfors arena 3","Kramfors"],["sundsvall isbana 3","Sundsvall"],["örnsköldsvik rink 3","Örnsköldsvik"],["härnösand ishall b-hall 3","Härnösand"],["timrå a-hall 3","Timrå"],["sollefteå utomhusrink 3","Sollefteå"],["kramfors sportcentrum isbana 3","Kramfors"],["sundsvall olympia 3","Sundsvall"],["örnsköldsvik isstadion 3","Örnsköldsvik"],["eskilstuna ishall","Eskilstuna"],["nyköping arena","Nyköping"],["katrineholm isbana","Katrineholm"],["strängnäs rink","Strängnäs"],["oxelösund ishall b-hall","Oxelösund"],["flen a-hall","Flen"],["eskilstuna utomhusrink","Eskilstuna"],["nyköping sportcentrum isbana","Nyköping"],["katrineholm olympia","Katrineholm"],["strängnäs isstadion","Strängnäs"],["oxelösund bandyrink","Oxelösund"],["flen ishall 2","Flen"],["eskilstuna arena 2","Eskilstuna"],["nyköping isbana 2","Nyköping"],["katrineholm rink 2","Katrineholm"],["strängnäs ishall b-hall 2","Strängnäs"],["oxelösund a-hall 2","Oxelösund"],["flen utomhusrink 2","Flen"],["eskilstuna sportcentrum isbana 2","Eskilstuna"],["nyköping olympia 2","Nyköping"],["katrineholm isstadion 2","Katrineholm"],["strängnäs bandyrink 2","Strängnäs"],["oxelösund ishall 3","Oxelösund"],["kalmar ishall","Kalmar"],["oskarshamn arena","Oskarshamn"],["västervik isbana","Västervik"],["vimmerby rink","Vimmerby"],["nybro ishall b-hall","Nybro"],["borgholm a-hall","Borgholm"],["kalmar utomhusrink","Kalmar"],["oskarshamn sportcentrum isbana","Oskarshamn"],["västervik olympia","Västervik"],["vimmerby isstadion","Vimmerby"],["nybro bandyrink","Nybro"],["borgholm ishall 2","Borgholm"],["kalmar arena 2","Kalmar"],["oskarshamn isbana 2","Oskarshamn"],["västervik rink 2","Västervik"],["vimmerby ishall b-hall 2","Vimmerby"],["nybro a-hall 2","Nybro"],["borgholm utomhusrink 2","Borgholm"],["kalmar sportcentrum isbana 2","Kalmar"],["halmstad ishall","Halmstad"],["varberg arena","Varberg"],["kungsbacka isbana","Kungsbacka"],["falkenberg rink","Falkenberg"],["laholm ishall b-hall","Laholm"],["halmstad a-hall","Halmstad"],["varberg utomhusrink","Varberg"],["kungsbacka sportcentrum isbana","Kungsbacka"],["falkenberg olympia","Falkenberg"],["laholm isstadion","Laholm"],["halmstad bandyrink","Halmstad"],["varberg ishall 2","Varberg"],["kungsbacka arena 2","Kungsbacka"],["falkenberg isbana 2","Falkenberg"],["laholm rink 2","Laholm"],["halmstad ishall b-hall 2","Halmstad"],["växjö ishall","Växjö"],["alvesta arena","Alvesta"],["ljungby isbana","Ljungby"],["älmhult rink","Älmhult"],["tingsryd ishall b-hall","Tingsryd"],["växjö a-hall","Växjö"],["alvesta utomhusrink","Alvesta"],["ljungby sportcentrum isbana","Ljungby"],["älmhult olympia","Älmhult"],["tingsryd isstadion","Tingsryd"],["växjö bandyrink","Växjö"],["alvesta ishall 2","Alvesta"],["ljungby arena 2","Ljungby"],["älmhult isbana 2","Älmhult"],["tingsryd rink 2","Tingsryd"],["växjö ishall b-hall 2","Växjö"],["karlskrona ishall","Karlskrona"],["ronneby arena","Ronneby"],["karlshamn isbana","Karlshamn"],["sölvesborg rink","Sölvesborg"],["olofström ishall b-hall","Olofström"],["karlskrona a-hall","Karlskrona"],["ronneby utomhusrink","Ronneby"],["karlshamn sportcentrum isbana","Karlshamn"],["sölvesborg olympia","Sölvesborg"],["olofström isstadion","Olofström"],["karlskrona bandyrink","Karlskrona"],["ronneby ishall 2","Ronneby"],["karlshamn arena 2","Karlshamn"],["sölvesborg isbana 2","Sölvesborg"],["olofström rink 2","Olofström"],["östersund ishall","Östersund"],["strömsund arena","Strömsund"],["åre isbana","Åre"],["sveg rink","Sveg"],["krokom ishall b-hall","Krokom"],["östersund a-hall","Östersund"],["strömsund utomhusrink","Strömsund"],["åre sportcentrum isbana","Åre"],["sveg olympia","Sveg"],["krokom isstadion","Krokom"],["östersund bandyrink","Östersund"],["strömsund ishall 2","Strömsund"],["visby ishall","Visby"],["slite arena","Slite"],["hemse isbana","Hemse"]]);
 const poolLocation=item=>{const hall=String(item.place||item.hall||'').trim();const key=hall.normalize('NFKC').toLocaleLowerCase('sv-SE');return {hall,city:arenaCity.get(key)||extraArenaCities.get(key)||extendedArenaCities.get(key)||String(item.city||item.stad||'').trim()||hall};};
 let poolMatchContext={pools:[],items:[],links:new Map(),summaries:new Map()};
 const samePool=(p,item,pools=poolMatchContext.pools,items=poolMatchContext.items)=>{
  const day=value=>String(value||'').slice(0,10);
  if(day(p.pool_date)!==day(item.date))return false;
  const linked=poolMatchContext.links?.get(item);if(linked)return String(p.id)===linked;
  // The saved card is authoritative when exactly one saved pool has the same date and rink.
  // Do not display a second imported card merely because its fixture list is incomplete.
  const normalized=value=>String(value||'').normalize('NFKC').trim().toLocaleLowerCase('sv-SE').replace(/^smehallen b$/,'smehallen');
  const known=value=>normalized(value)&&!/inställ|inställd|cancelled|okänd|ej angiven/iu.test(normalized(value));
  const savedHall=normalized(p.hall),importedHall=normalized(item.hall||item.place);
  if(known(savedHall)&&known(importedHall)&&savedHall===importedHall){
   const stored=poolMatchContext.summaries?.get(String(p.id))||[];
   const incoming=Array.isArray(item.matches)?item.matches:[];
   const opponent=m=>normalized(m.opponent||m.motstandare);
   // Never hide a genuinely different schedule. Partial overlapping fixture lists are duplicates.
   if(stored.length&&incoming.length&&!stored.some(a=>incoming.some(b=>opponent(a)&&opponent(a)===opponent(b))))return false;
   return true;
  }
  // A different identified rink is a different event, even on the same day.
  if(known(savedHall)&&known(importedHall))return false;
  // Fixture-only matching remains conservative for ambiguous saved pools.
  if(item.matches?.length&&poolMatchContext.summaries?.get(String(p.id))?.length)return false;
  const text=value=>String(value||'').normalize('NFKC').replace(/\s+/g,' ').trim().toLocaleLowerCase('sv-SE');
  const location=poolLocation(item),place=text(p.place),hall=text(p.hall);
  if(place&&place===text(location.city)&&(hall?hall===text(location.hall):items.filter(other=>other.type==='pool'&&day(other.date)===day(item.date)&&text(poolLocation(other).city)===place).length<=1))return true;
  const unknown=value=>!text(value)||/inställ|inställd|cancelled|okänd|ej angiven/iu.test(text(value));
  if(!unknown(item.place||item.hall)&&!unknown(p.hall||p.place))return false;
  // Missing venue is only safe to reconcile when both sides have one pool that day.
  return pools.filter(other=>day(other.pool_date)===day(p.pool_date)).length===1&&items.filter(other=>other.type==='pool'&&day(other.date)===day(item.date)).length===1;
 };
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const calendarDate=value=>String(value||'').slice(0,10);
 const calendarMatchTime=m=>{
  const match=String(m.startTime||m.start_time||m.time||'').trim().match(/\b(\d{1,2}):(\d{2})\b/);
  if(!match||Number(match[1])>23||Number(match[2])>59)return '';
  const time=match[1].padStart(2,'0')+':'+match[2];
  return time==='00:00'?'':time;
 };
 const calendarMatchOpponent=m=>String(m.opponent||m.motstandare||m['Motståndare']||'').trim();
 const matchesForPool=(item,calendarMatches)=>{
  const linked=Array.isArray(item.matches)?item.matches:[];
  const poolId=String(item.activityId||item.activity_id||item.id||'').trim();
  const candidates=item.manualSchedule?linked:[...linked,...calendarMatches.filter(m=>{
   const matchPoolId=String(m.poolActivityId||m.pool_activity_id||m.poolId||m.pool_id||'').trim();
   if(poolId&&matchPoolId)return poolId===matchPoolId;
   // A date can contain multiple pools at different venues. Never attach by date alone.
   const venue=value=>String(value||'').normalize('NFKC').replace(/\s+/g,' ').trim().toLocaleLowerCase('sv-SE');
   const poolVenue=venue(item.hall||item.place),matchVenue=venue(m.hall||m.place);
   return calendarDate(m.date)===calendarDate(item.date)&&!!poolVenue&&poolVenue===matchVenue;
  })];
  const seen=new Set();
  return candidates.map(m=>({...m,startTime:calendarMatchTime(m),opponent:calendarMatchOpponent(m)}))
   .filter(m=>m.opponent)
   .filter(m=>{if(item.manualSchedule)return true;const key=[m.startTime,m.opponent,m.place||'',m.ownTeam||''].join('|');if(seen.has(key))return false;seen.add(key);return true;})
   .sort((a,b)=>item.manualSchedule?0:(a.startTime||'99:99').localeCompare(b.startTime||'99:99')).slice(0,16);
 };
 let latestCompletionItems=null;
 function renderCompletionButtons(items,existingPools){
   for(const pool of existingPools.filter(p=>p.active!==false&&!p.schedule_edited)){
    const candidates=items.filter(item=>item.type==='pool'&&samePool(pool,item)&&Array.isArray(item.matches)&&item.matches.length);
    const card=document.querySelector('[data-pool-status-id="'+Number(pool.id)+'"]')?.closest('.nsk-pool-content');if(!card||candidates.length!==1||card.querySelector('[data-complete-calendar]'))continue;
    const button=document.createElement('button');button.type='button';button.dataset.completeCalendar=String(pool.id);button.textContent='Komplettera matcher från spelschemat';button.className='row-btn nsk-action';button.onclick=async()=>{if(!confirm('Komplettera saknade matcher och starttider? Befintliga uppställningar och ifyllda tider behålls.'))return;button.disabled=true;try{const {completeCalendarPool}=await import(new URL('calendar-match-plan.mjs',nskVersionRoot()).href);const result=await completeCalendarPool(DB,pool.id,matchesForPool(candidates[0],[]));button.textContent=result.added+' matcher tillagda, '+(result.updated||0)+' tider kompletterade.';}catch(error){button.disabled=false;alert(error.message);}};card.querySelector('.nsk-pool-secondary-actions')?.append(button);
   }
 }
 // Calendar ordering and counts use the summary only. Build controls and match
 // rows on the first opening, so closed/archive cards cost no detail DOM.
 function appendLazyCalendarCard(row,summary,buildContent){
  row.append(summary);
  function open(){
   if(!row.open)return;
   row.append(buildContent());
   row.removeEventListener('toggle',open);
  }
  row.addEventListener('toggle',open);
 }
 let latestCalendarPools=null;
 window.addEventListener('nsk:saved-pools-rendered',()=>{show();});
 function renderUpcomingCalendarPools(items,calendarMatches=[]){
  latestCalendarPools=[items,calendarMatches];
  const box=document.getElementById('savedPoolsList');
  if(!box)return;
  const section=box.querySelector('.pool-overview-section');
  if(!section)return;
  document.querySelectorAll('[data-svenskalag-pool]').forEach(node=>node.remove());
  const title=section.querySelector('h2');
  if(!title)return;
  const archivedSection=box.querySelectorAll('.pool-overview-section')[1],archivedFragment=document.createDocumentFragment();
  const visibleItems=items.filter(item=>!item.calendarHidden);
  const existing=Array.from(section.querySelectorAll(':scope > details.nsk-pool-row')).length;
  title.textContent='Kommande poolspel ('+(existing+visibleItems.length)+')';
  const empty=section.querySelector('.listrow');
  if(empty)empty.hidden=visibleItems.length>0;

  const fragment=document.createDocumentFragment();
  for(const item of items){
   const row=document.createElement('details');
   row.className='nsk-pool-row';
   row.dataset.svenskalagPool='1';row.dataset.poolFinished=String(!!item.calendarHidden);
   row.dataset.poolDate=calendarDate(item.date).replaceAll('-','');
   const summary=document.createElement('summary');
   summary.className='nsk-pool-summary';
   const name=document.createElement('span');
   name.className='nsk-pool-name';
   name.textContent=[nskPoolWeekday(item.date),poolLocation(item).city||'Poolspel',item.date].filter(Boolean).join(' • ');
   const origin=document.createElement('span');
   origin.className='nsk-pool-hall';
   origin.textContent=poolLocation(item).hall||'Ishall ej angiven';
   const chevron=document.createElement('span');
   chevron.className='nsk-pool-chevron';
   chevron.setAttribute('aria-hidden','true');
   chevron.textContent='⌄';
   summary.append(name,origin,chevron);if(item.calendarHidden){const badge=document.createElement('small');badge.className='small';badge.textContent=' · Borttagen';name.append(badge);}
   const matches=matchesForPool(item,calendarMatches);
   // Keep the summary's match times available before the lazy card body opens.
   row.dataset.poolMatchStarts=matches.map(match=>match.startTime||'').join('|');
   const gathering=nskPoolGathering(matches.map(match=>match.startTime));
   if(gathering){origin.dataset.gathering=gathering;origin.textContent+=' • '+gathering;}
   appendLazyCalendarCard(row,summary,()=>{
    const content=document.createElement('div');
    content.className='nsk-pool-content';
    const note=document.createElement('p');
    note.textContent='Importerat från SvenskaLag. Matchschema och laguppställning är ännu inte skapade i NSK.';
    note.className='small';
    note.textContent='Källa: '+(item.source||'SvenskaLag')+'.';if(item.sourceUrl){const link=document.createElement('a');link.href=item.sourceUrl;link.target='_blank';link.rel='noopener';link.textContent=' Visa spelschemat';note.append(link);}
    if(item.notice){const warning=document.createElement('p');warning.textContent=item.notice;warning.className='small';warning.setAttribute('role','alert');content.append(warning);}
    const primary=document.createElement('div');primary.className='nsk-pool-actions nsk-calendar-primary';primary.hidden=!!item.calendarHidden;content.append(primary);
    if(matches.length){
     const matchBox=document.createElement('div');matchBox.className='nsk-pool-match-summary';
     const heading=document.createElement('strong');heading.textContent='Matcher';const bar=document.createElement('div');bar.className='nsk-pool-match-heading';bar.append(heading);if(!item.calendarHidden){const edit=document.createElement('button');edit.type='button';edit.className='row-btn nsk-schedule-edit-button';edit.textContent='Redigera';edit.dataset.editCalendarSchedule='1';edit._calendarSchedule={...item,matches};bar.append(edit);}matchBox.append(bar);
     const teamCount=matches.length>4?2:1;
     const firstTeamCount=Math.ceil(matches.length/teamCount);
     let lastTeam=0;
     matches.forEach((m,i)=>{
      const team=i<firstTeamCount?1:2;
      const matchNo=team===1?i+1:i-firstTeamCount+1;
      if(team!==lastTeam){const teamHeading=document.createElement('strong');teamHeading.textContent='Lag '+team;const group=document.createElement('div');group.className='nsk-pool-match-team';group.append(teamHeading);matchBox.append(group);lastTeam=team;}
      const group=matchBox.lastElementChild;
      const line=document.createElement('div');line.className='small nsk-pool-match-line';
      group.append(line);
      for(const [cls,label] of [['nsk-pool-match-number','Match '+matchNo],['nsk-pool-match-time',m.startTime||'Tid ej angiven'],['nsk-pool-match-opponent',m.opponent]]){const span=document.createElement('span');span.className=cls;span.textContent=label;line.append(span);}
     });
     content.append(matchBox);
    }else{
     const missing=document.createElement('p');missing.className='small';missing.textContent='Matchuppgifter har ännu inte hämtats till NSK. De kan finnas publicerade i SvenskaLag.';content.append(missing);if(!item.calendarHidden){const edit=document.createElement('button');edit.type='button';edit.className='row-btn nsk-schedule-edit-button';edit.textContent='Redigera matcher';edit.dataset.editCalendarSchedule='1';edit._calendarSchedule={...item,matches:[]};content.append(edit);}
    }
    const grid=document.createElement('div');grid.className='nsk-pool-grid';
    for(const [symbol,label] of [['♙','Laguppställning'],['↻','Bytesschema']]){
     const button=document.createElement('button');button.type='button';button.className='nsk-pool-function';
     button.addEventListener('click',()=>openCalendarPool(label==='Bytesschema'?'shift':'lineup',button));
     const icon=document.createElement('span');icon.className='nsk-pool-function-icon';icon.setAttribute('aria-hidden','true');icon.textContent=symbol;
     const name=document.createElement('span');name.textContent=label;button.append(icon,name);grid.append(button);
    }
    grid.hidden=!!item.calendarHidden;content.append(grid);
    content.append(note);
    const actions=document.createElement('div');
    actions.className='nsk-pool-actions';
    const create=document.createElement('button');
    create.type='button';
    create.className='start-pool-btn nsk-action nsk-action--primary nsk-action--wide';
    create.textContent='Påbörja poolspel';
    async function openCalendarPool(action,button){
     if(item.notice&&action!=='edit'&&!confirm(item.notice+' Fortsätta?'))return;
     if(action==='finish'&&!confirm('Avsluta poolspelet? Matcher, laguppställningar och bytesscheman sparas.'))return;
     button.disabled=true;
     try{
      const pools=await DB.listPools();
      const match=pools.find(p=>samePool(p,item,pools));
      if(match){
       if(action==='edit'){sessionStorage.setItem('nsk2_edit_pool_id',String(match.id));(window.NSKNavigate||((url)=>{(window.location||location).href=url;}))('../skapapoolspel/');return;}
       if(action==='finish'){await DB.updatePoolActive(match.id,false);(window.NSKNavigate?window.NSKNavigate(location.href,{reload:true,replace:true}):location.reload());return;}
       sessionStorage.setItem('nsk2_pool_id',String(match.id));sessionStorage.setItem('nsk2_lag_nr','1');sessionStorage.setItem('nsk2_match_no','1');
       (window.NSKNavigate||((url)=>{(window.location||location).href=url;}))(action==='shift'?'../bytesschema/':action==='lineup'?'../laguppstallning/index.html':'../lag/');return;
      }
      const validMatches=matchesForPool(item,calendarMatches);
      if(!validMatches.length&&action!=='edit')throw Error('Kalendern saknar matchuppgifter. Öppna Redigera för att komplettera och spara poolspelet.');
      sessionStorage.removeItem('nsk2_edit_pool_id');
      sessionStorage.removeItem('nsk2_calendar_auto_save_once');
      sessionStorage.setItem('nsk2_svenskalag_pool_draft',JSON.stringify({date:item.date,place:poolLocation(item).city,hall:poolLocation(item).hall,matches:validMatches.map(m=>({startTime:m.startTime,opponent:m.opponent,place:m.place||''}))}));
      if(action!=='edit')sessionStorage.setItem('nsk2_calendar_auto_save_once','1');
      const query=new URLSearchParams({calendar_action:action,calendar_date:item.date,calendar_place:poolLocation(item).city||''});
      (window.NSKNavigate||((url)=>{(window.location||location).href=url;}))('../skapapoolspel/?'+query);
     }catch(error){button.disabled=false;alert(error.message||'Poolspelet kunde inte öppnas.');}
    }
    create.addEventListener('click',()=>openCalendarPool('start',create));
    create.hidden=!!item.calendarHidden;primary.append(create);
    const secondary=document.createElement('div');secondary.className='nsk-pool-secondary-actions';
    for(const [label,action,cls] of [['Redigera','edit','edit'],['Avsluta','finish','finish']]){
     const button=document.createElement('button');button.type='button';button.className='row-btn nsk-action nsk-action--'+cls;button.textContent=label;button.hidden=!!item.calendarHidden;
     button.addEventListener('click',()=>openCalendarPool(action,button));secondary.append(button);
    }
    const remove=document.createElement('button');remove.type='button';remove.className='row-btn nsk-action nsk-action--delete';remove.textContent=item.calendarHidden?'Ta bort permanent':'Ta bort';
    remove.addEventListener('click',async()=>{
     if(!confirm(item.calendarHidden?'Ta bort poolspelet permanent? Detta kan inte ångras.':'Flytta poolspelet till Avslutade och markera det som Borttagen?'))return;
     remove.disabled=true;
     try{if(item.calendarHidden)await changeCalendarVisibility(item,true);await changeCalendarVisibility(item,true,!!item.calendarHidden);await show();if(item.calendarHidden)return;const message=document.createElement('p');message.textContent='Poolspelet har tagits bort. ';const undo=document.createElement('button');undo.type='button';undo.textContent='Ångra';undo.onclick=async()=>{undo.disabled=true;try{await changeCalendarVisibility(item,false);message.remove();await show();}catch(error){undo.disabled=false;alert(error.message);}};message.append(undo);section.append(message);}
     catch(error){remove.disabled=false;alert(error.message||'Poolspelet kunde inte tas bort.');}
    });secondary.append(remove);
    if(item.calendarHidden){const restore=document.createElement('button');restore.type='button';restore.className='row-btn nsk-action';restore.textContent='Återställ';restore.onclick=async()=>{restore.disabled=true;try{await changeCalendarVisibility(item,false);await show();}catch(error){restore.disabled=false;alert(error.message);}};secondary.append(restore);}
    actions.append(secondary);
    content.append(actions);
    return content;
   });
   if(item.calendarHidden&&archivedSection)archivedFragment.append(row);else fragment.append(row);
  }
  section.append(fragment);if(archivedSection){archivedSection.append(archivedFragment);const count=archivedSection.querySelectorAll(':scope > details.nsk-pool-row').length;archivedSection.querySelector('h2').textContent='Avslutade poolspel ('+count+')';const empty=archivedSection.querySelector('.listrow');if(empty)empty.hidden=count>0;}
  // Saved pools and calendar-only pools share the same chronological order.
  const rows=Array.from(section.querySelectorAll(':scope > details.nsk-pool-row'));
  const poolDate=row=>row.dataset.poolDate||'99999999';
  rows.sort((a,b)=>poolDate(a).localeCompare(poolDate(b)));
  rows.forEach(row=>section.append(row));
 }
 async function changeCalendarVisibility(item,hidden,permanent=false){
  const base=String(window.APP_CONFIG?.API_URL||'https://nsk-api.peter-hasselberg.workers.dev').replace(/\/$/,''),token=Auth.getToken();
  if(!token||!poolMatchContext.teamId)throw Error('Logga in igen och ladda om kalendern.');
  let keys=[...new Set([...(item.sourceKeys||[]),item.key].filter(Boolean))];
  if(!keys.length&&item.activityId){await show();const fresh=poolMatchContext.items.find(p=>p.type==='pool'&&p.activityId===item.activityId&&calendarDate(p.date)===calendarDate(item.date));if(fresh)keys=[...new Set([...(fresh.sourceKeys||[]),fresh.key].filter(Boolean))];}
  if(!keys.length)throw Error('Kalenderkopplingen saknas. Ladda om sidan.');
  const response=await fetch(base+'/api/training?team_id='+encodeURIComponent(poolMatchContext.teamId)+'&action=calendar-pool-visibility',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({keys,hidden,permanent})});
  if(!response.ok)throw Error(response.status===403?'Du saknar behörighet att ta bort poolspel.':'Poolspelet kunde inte uppdateras. Ladda om och försök igen.');
 }
 let calendarReady=false;
 let showGeneration=0;
 let trainingSnapshot=null;
 function renderCalendarTrainings(calendarTrainings,context){
   const trainingBox=document.getElementById('activityList')||document.getElementById('savedTrainingsList');
   const today=new Date().toLocaleDateString('sv-SE',{year:'numeric',month:'2-digit',day:'2-digit'});
   const upcomingCalendarTrainings=calendarTrainings;
   if(trainingBox){
    trainingBox.querySelectorAll('[data-svenskalag-training]').forEach(node=>node.remove());
    const savedSessions=Array.from(trainingBox.querySelectorAll('details[data-date]')).map(node=>({node,date:decodeURIComponent(node.dataset.date||''),hall:(node.querySelector('.nsk-pool-hall')?.dataset.roomHall||node.querySelector('.nsk-pool-hall')?.textContent||'').trim().toLocaleLowerCase('sv-SE')}));
    for(const item of upcomingCalendarTrainings){
     const hallName=String(item.hall||item.place||'').trim().toLocaleLowerCase('sv-SE');
     const saved=savedSessions.find(s=>s.date===item.date);
     if(saved){
      saved.node.dataset.trainingGroup=item.trainingGroup||'';
      const hall=saved.node.querySelector('.nsk-pool-hall');
      if(hall&&(saved.hall==='hall ej vald'||!saved.hall)&&calendarTrainings.filter(event=>event.date===item.date).length===1){hall.textContent=item.hall||item.place||'Hall ej vald';hall.dataset.roomHall=hall.textContent;saved.hall=hallName;}
      const time=saved.node.querySelector('.nsk-training-time');
      const matching=calendarTrainings.filter(event=>event.date===item.date&&String(event.hall||event.place||'').trim().toLocaleLowerCase('sv-SE')===hallName);
      if(time&&!time.textContent.trim()&&matching.length===1&&(saved.hall===hallName||saved.hall==='hall ej vald'))time.textContent=[item.startTime,item.endTime].filter(Boolean).join('–');
      continue;
     }
     const row=document.createElement('details');row.className='nsk-pool-row';row.dataset.svenskalagTraining='1';row.dataset.date=item.date;row.dataset.trainingGroup=item.trainingGroup||'';
     const summary=document.createElement('summary');summary.className='nsk-pool-summary';
     const name=document.createElement('span');name.className='nsk-pool-name';const day=new Date(item.date+'T12:00:00');
     const weekday=Number.isNaN(day.getTime())?'Träning':day.toLocaleDateString('sv-SE',{weekday:'long'});
     name.textContent=weekday.charAt(0).toLocaleUpperCase('sv-SE')+weekday.slice(1)+' • '+item.date;
     const hall=document.createElement('span');hall.className='nsk-pool-hall';hall.textContent=item.hall||item.place||'Hall ej angiven';
     const time=document.createElement('span');time.className='nsk-training-time';time.textContent=[item.startTime||item.start_time,item.endTime||item.end_time].filter(Boolean).join('–');
     const arrow=document.createElement('span');arrow.className='nsk-pool-chevron';arrow.setAttribute('aria-hidden','true');arrow.textContent='⌄';
     summary.append(name,hall,time,arrow);
     appendLazyCalendarCard(row,summary,()=>{
      const content=document.createElement('div');content.className='nsk-pool-content';
      content.innerHTML=window.NSKTrainingCards.actions(item.date,item.hall||'');
      if(context?.canRemove){
       const actions=document.createElement('div');actions.className='nsk-training-delete-row';
       const remove=document.createElement('button');remove.type='button';remove.className='nsk-training-delete';remove.textContent='Ta bort';
       const status=document.createElement('p');status.className='small';status.setAttribute('role','status');
       remove.addEventListener('click',async()=>{
        if(Auth.activeTeam()!==context.team||Auth.getToken()!==context.token)return;
        if(!confirm('Ta bort kalenderträningen '+item.date+' för hela laget?'))return;
        remove.disabled=true;
        try{
         const response=await fetch(context.url+'&action=calendar-training-remove',{
          method:'POST',headers:{Authorization:'Bearer '+context.token,'Content-Type':'application/json'},
          body:JSON.stringify({date:item.date}),cache:'no-store'
         });
         const result=await response.json();
         if(!response.ok||result.removed!==true)throw Error(result.error||'Kalenderträningen kunde inte tas bort.');
         window.NSKViewCache?.clear();
         if(trainingSnapshot===context){
          context.items=context.items.filter(training=>training.date!==item.date);
          renderCalendarTrainings(context.items,context);
         }
        }catch(error){status.textContent=error.message||'Kalenderträningen kunde inte tas bort.';}
        finally{remove.disabled=false;}
       });
       actions.append(remove,status);content.append(actions);
      }
      return content;
     });
     trainingBox.append(row);
    }
    const pastTitle=trainingBox.querySelector('#pastTrainingsTitle');
    const upcomingRows=Array.from(trainingBox.querySelectorAll('details[data-date]')).filter(row=>decodeURIComponent(row.dataset.date)>=today);
    upcomingRows.sort((a,b)=>decodeURIComponent(a.dataset.date).localeCompare(decodeURIComponent(b.dataset.date)));
    for(const row of upcomingRows){trainingBox.append(row);}
    const upcomingTitle=trainingBox.querySelector('#upcomingTrainingsTitle');
    if(upcomingTitle)upcomingTitle.textContent='Kommande träningar ('+upcomingRows.length+')';
    window.NSKTrainingCards.reorder(trainingBox);
    if(upcomingCalendarTrainings.length){const empty=Array.from(trainingBox.children).find(node=>node.tagName!=='DETAILS');if(empty&&/Inga gemensamt sparade träningar/.test(empty.textContent||''))empty.remove();}
   }
 }
 window.addEventListener('nsk:saved-trainings-rendered',()=>{
  const snapshot=trainingSnapshot;
  if(snapshot&&snapshot.team===Auth.activeTeam()&&snapshot.token===Auth.getToken())renderCalendarTrainings(snapshot.items,snapshot);
 });
 async function show(){
  const generation=++showGeneration;calendarReady=false;trainingSnapshot=null;
  const root=document.getElementById('svenskalagSavedEvents');
  if(!root)return;
  const status=document.getElementById('svenskalagReadStatus');
  if(status){status.hidden=true;status.replaceChildren();}
  try{
   await Auth.init();
   const team=Auth.activeTeam(),token=Auth.getToken();
   if(team!=='NSK Team 18'){root.textContent='Kalendern gäller NSK Team 18.';return;}
   if(!token){root.textContent='Logga in för att se kalendern.';return;}
   const base=String(window.APP_CONFIG?.API_URL||'https://nsk-api.peter-hasselberg.workers.dev').replace(/\/$/,'');
   const headers={Authorization:'Bearer '+token};
   const response=await fetch(base+'/api/lag',{headers,cache:'no-store'});
   if(!response.ok)throw Error('Kunde inte läsa lag');
   const data=await response.json();
   const teams=Array.isArray(data.results)?data.results:Array.isArray(data)?data:[];
   const matched=teams.filter(t=>t.Namn===team&&String(t['Säsong'])==='2026');
   if(matched.length!==1)throw Error('Lagkopplingen saknas');
   const events=await fetch(base+'/api/training?team_id='+encodeURIComponent(matched[0].id)+'&action=svenskalag-saved&training_history=1&include_removed=1',{headers,cache:'no-store'});
   if(!events.ok)throw Error('Kalendern kunde inte läsas');
   const result=await events.json();let items=Array.isArray(result.items)?result.items:[];
   if(generation!==showGeneration||Auth.activeTeam()!==team||Auth.getToken()!==token)return;
   trainingSnapshot={team,token,url:base+'/api/training?team_id='+encodeURIComponent(matched[0].id),canRemove:Auth.can?.('lineup:edit',team)===true,items:items.filter(item=>item.type==='training')};
   renderCalendarTrainings(trainingSnapshot.items,trainingSnapshot);
   if(!items.length){root.textContent='Inga kommande kalenderaktiviteter importerade ännu.';renderUpcomingCalendarPools([]);}
   let existingPools=[];
   try{existingPools=await DB.listPools();}
   catch(error){
    root.textContent='Kunde inte kontrollera sparade poolspel. Kalenderimporten är tillfälligt spärrad för att undvika dubbletter.';
    renderUpcomingCalendarPools([]);
    return;
   }
   let links=new Map(),summaries=new Map();
   try{
    const relevant=existingPools.filter(p=>items.some(item=>item.type==='pool'&&calendarDate(item.date)===calendarDate(p.pool_date)));
    try{summaries=typeof DB.listPoolMatchSummaries==='function'&&relevant.length?await DB.listPoolMatchSummaries(relevant.map(p=>p.id)):new Map();}catch(error){console.warn('Matchuppgifter kunde inte hämtas för kalenderkopplingen',error);}
    const {reconcileCalendarPools}=await import(new URL('calendar-pool-reconcile.mjs?v='+encodeURIComponent(window.NSK_VERSION||'1'),nskVersionRoot()).href);
    const reconciled=reconcileCalendarPools(items,existingPools,summaries);items=reconciled.items;links=reconciled.links;
   }catch(error){console.warn('Kalenderkopplingen kunde inte kontrolleras',error);}
   if(generation!==showGeneration)return;
   calendarReady=true;
   poolMatchContext={pools:existingPools,items,links,summaries,teamId:matched[0].id};
   for(const hall of document.querySelectorAll('[data-pool-hall-id]')){
    if(hall.dataset.gathering)continue;
    const pool=existingPools.find(pool=>String(pool.id)===hall.dataset.poolHallId);
    const event=pool&&items.find(item=>item.type==='pool'&&samePool(pool,item));
    if(!event)continue;
    if(event.notice){const card=hall.closest('details')?.querySelector('.nsk-pool-content');if(card&&!card.querySelector('[data-calendar-notice]')){const warning=document.createElement('p');warning.dataset.calendarNotice='1';warning.className='small';warning.setAttribute('role','alert');warning.textContent=event.notice;card.prepend(warning);}}
    const gathering=nskPoolGathering(matchesForPool(event,items.filter(item=>item.type==='match')).map(match=>match.startTime));
    if(gathering){hall.dataset.gathering=gathering;hall.textContent=[pool.hall,gathering].filter(Boolean).join(' • ');}
   }
   latestCompletionItems=[items,existingPools];renderCompletionButtons(items,existingPools);
   const calendarPools=items.filter(item=>item.type==='pool'&&!existingPools.some(p=>samePool(p,item)));
   const calendarOthers=items.filter(item=>item.type!=='pool');
   const calendarTrainings=calendarOthers.filter(item=>item.type==='training');
   const calendarOtherEvents=calendarOthers.filter(item=>item.type!=='training');
   const trainingBox=document.getElementById('activityList')||document.getElementById('savedTrainingsList');
   if(calendarOtherEvents.length)root.innerHTML=calendarOtherEvents.map(item=>{
    const kind={pool:'Poolspel',match:'Match'}[item.type]||'Aktivitet';
    const detail=item.type==='match'?[item.startTime,item.opponent].filter(Boolean).join(' • '):(item.place||'Plats ej angiven');
    return '<details class="nsk-pool-row"><summary class="nsk-pool-summary"><span class="nsk-pool-name">'+esc(kind+' • '+item.date)+'</span><span class="nsk-pool-hall">'+esc(detail)+'</span><span class="nsk-pool-chevron" aria-hidden="true">⌄</span></summary><div class="nsk-pool-content"><p>'+esc(detail)+'</p><p class="small">Källa: SvenskaLag. Kalenderuppgiften är skrivskyddad.</p></div></details>';
   }).join('');
   else root.textContent='Poolspel visas under Kommande poolspel och träningar under Träningar.';
   renderUpcomingCalendarPools(calendarPools,items.filter(item=>item.type==='match'));
   // Optional enrichment must never prevent the calendar from rendering.
   void fetch(base+'/api/training?team_id='+encodeURIComponent(matched[0].id)+'&action=changing-rooms',{headers,cache:'no-store'})
    .then(async response=>{
     if(!response.ok)return;
     const rooms=await response.json();
     if(Auth.activeTeam()===team&&Auth.getToken()===token)window.NSKChangingRooms?.render(trainingBox,rooms);
    }).catch(()=>{});
   const button=document.getElementById('svenskalagRefreshButton');
   if(button){
   button.disabled=false;button.textContent='Hämta poolspel och träningar';button.title='Hämtar från SvenskaLag och SweHockey';
   button.style.marginTop='12px';
   button.onclick=async()=>{
    button.disabled=true;button.textContent='Hämtar kalender…';
    try{
     const refresh=await fetch(base+'/api/training?team_id='+encodeURIComponent(matched[0].id)+'&action=svenskalag-refresh',{method:'POST',headers,cache:'no-store'});
     if(refresh.status===403)throw Error('Du saknar behörighet att hämta kalendern');
     if(!refresh.ok)throw Error('Hämtningen misslyckades. Försök igen senare.');
     const result=await refresh.json();
     await show();
     if(result.swehockey?.ok===false){const notice=document.createElement('p');notice.textContent=result.swehockey.error;notice.setAttribute('role','alert');button.after(notice);}
     if(result.changingRooms?.ok===false){const notice=document.createElement('p');notice.textContent=result.changingRooms.error;notice.setAttribute('role','alert');button.after(notice);}
    }catch(error){
     button.disabled=false;button.textContent='Hämta poolspel och träningar';button.title='Hämtar från SvenskaLag och SweHockey';
     const notice=document.createElement('p');notice.textContent=error.message||'Hämtningen misslyckades';
     notice.setAttribute('role','alert');button.after(notice);
    }
   };
   }
  }catch(error){
   if(generation!==showGeneration)return;
   console.warn('SvenskaLag-kalendern kunde inte läsas',error);
   if(!status)return;
   const retry=document.createElement('button');
   retry.type='button';
   retry.textContent='Försök läsa kalendern igen';
   retry.addEventListener('click',()=>void show(),{once:true});
   status.replaceChildren('Kalenderaktiviteterna kunde inte läsas. ',retry);
   status.hidden=false;
  }
 }
 async function savedPoolState(pool,removed,permanent=false,extra={}){
  const base=String(window.APP_CONFIG?.API_URL||'https://nsk-api.peter-hasselberg.workers.dev').replace(/\/$/,''),token=Auth.getToken();
  const response=await fetch(base+'/api/training?team_id='+encodeURIComponent(pool.team_id||poolMatchContext.teamId)+'&action=pool-removal-state',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({poolId:Number(pool.id),date:calendarDate(pool.pool_date),removed,permanent,...extra})});
  if(!response.ok)throw Error('Poolspelets status kunde inte sparas. Försök igen.');
 }
 async function linkedPoolSources(pool,refresh=true){
  if(refresh||!calendarReady)await show();if(!calendarReady)throw Error('Kalenderkopplingen kunde inte kontrolleras. Försök igen.');
  const items=poolMatchContext.items.filter(item=>item.type==='pool'&&samePool(pool,item));
  return {manualScheduleRevision:Math.max(0,...items.map(item=>Number(item.manualScheduleRevision)||0)),sourceKeys:[...new Set(items.flatMap(item=>[...(item.sourceKeys||[]),item.key]).filter(Boolean))]};
 }
 async function saveImportedSchedule(item,matches){
  const keys=[...new Set([...(item.sourceKeys||[]),item.key].filter(Boolean))];if(!keys.length)throw Error('Kalenderkopplingen saknas. Ladda om sidan.');
  const base=String(window.APP_CONFIG?.API_URL||'https://nsk-api.peter-hasselberg.workers.dev').replace(/\/$/,''),token=Auth.getToken();
  const response=await fetch(base+'/api/training?team_id='+encodeURIComponent(poolMatchContext.teamId)+'&action=calendar-pool-schedule',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({keys,matches,revision:Number(item.manualScheduleRevision)||0})});
  if(!response.ok)throw Error('Matchschemat kunde inte sparas. Ladda om och kontrollera uppgifterna.');
 }
 window.NSKCalendarPools={saveImportedSchedule,getSavedScheduleSources:pool=>linkedPoolSources(pool,false),lockSchedule:pool=>savedPoolState(pool,!!pool.removed,false,{scheduleEdited:true}),async saveSavedScheduleSources(pool,matches,sources){const item=sources||await linkedPoolSources(pool);if(item.sourceKeys.length)await saveImportedSchedule(item,matches);},async setSavedPoolRemoved(pool,removed){
  const item=await linkedPoolSources(pool);await savedPoolState(pool,removed);
  try{if(item.sourceKeys.length)await changeCalendarVisibility(item,removed);}
  catch(error){await savedPoolState(pool,!!pool.removed);throw error;}
 },async preparePermanentSavedPool(pool){
  const item=await linkedPoolSources(pool);if(!pool.removed)await savedPoolState(pool,true);if(item.sourceKeys.length)await changeCalendarVisibility(item,true);
  return async()=>{if(item.sourceKeys.length)await changeCalendarVisibility(item,true,true);await savedPoolState(pool,true,true);};
 }};
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',show,{once:true});else show();
})();
