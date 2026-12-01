# 004 — Border reconciliation audit (round 3a)

Audit-only comparison of our 204 polities against Cliopatria v0.2.2 and OpenHistoricalMap 1804. No geometry was changed in this pass.

## Summary

- Polities audited: **204**
- Matched: **173** (104 by name, 69 by geometry max-IoU)
- No match: **31** · flagged IoU < 0.6: **118** · below grid (< 1 cell): **8**
- Land cells on the grid: 314,019
- Reference features unmatched: 60

## Method

- Grid: 0.25° lon/lat cell centres (1440×720); only land cells (world-atlas 110m land).
- Cells rasterised by scanline with the even-odd rule; rings unwrapped across the antimeridian.
- Our polity cells come from the same lon/lat source geometry that generates the projected `d` paths in `src/world-data.js`: the `countries` union (world-atlas 110m) plus authored `polys`.
- IoU = |A∩B| / |A∪B| over land-cell sets; coverage = |A∩B| / |A|.
- Match selection: name normalisation (diacritics folded, title words stripped, curated cross-language aliases) first; otherwise the reference feature with maximum IoU.
- Flags: `iou<0.6` and `no-match`; ranking = area × (1 − IoU).
- Deterministic: no randomness, no timestamps; dataset sha256 hashes are recorded in the JSON.

## Top 15 offenders (area × (1 − IoU))

| #   | Polity                                 | Geometry source                  | Matched feature            | Dataset    | Method   | IoU   | Coverage | Area km²   | Score      | Flags    |
| --- | -------------------------------------- | -------------------------------- | -------------------------- | ---------- | -------- | ----- | -------- | ---------- | ---------- | -------- |
| 1   | Antarctica                             | modern countries union           | —                          | —          | —        | —     | —        | 12,236,288 | 12,236,288 | no-match |
| 2   | Tibet                                  | authored polys                   | Qing Dynasty               | cliopatria | geometry | 0.083 | 0.984    | 1,166,318  | 1,069,565  | iou<0.6  |
| 3   | Dutch East Indies — Eastern isles      | authored polys                   | Nederlands-Indië           | ohm        | name     | 0.067 | 0.843    | 1,131,641  | 1,055,842  | iou<0.6  |
| 4   | Regency of Tripoli                     | authored polys                   | Karamanli Dynasty          | cliopatria | name     | 0.067 | 0.067    | 1,074,687  | 1,002,312  | iou<0.6  |
| 5   | Ottoman Empire                         | countries union + authored polys | Ottoman Empire             | cliopatria | name     | 0.595 | 0.850    | 2,368,246  | 960,072    | iou<0.6  |
| 6   | Ottoman Egypt                          | authored polys                   | دولتْ علیّه عثمانیّه          | ohm        | geometry | 0.178 | 0.783    | 1,129,893  | 928,563    | iou<0.6  |
| 7   | Bengal Presidency (East India Company) | authored polys                   | Company Raj                | ohm        | geometry | 0.396 | 0.464    | 1,321,141  | 797,728    | iou<0.6  |
| 8   | Peru                                   | authored polys                   | Virreinato del Perú        | ohm        | name     | 0.240 | 0.965    | 973,661    | 740,104    | iou<0.6  |
| 9   | Regency of Algiers                     | authored polys                   | دولة الجزائر               | ohm        | name     | 0.439 | 0.442    | 1,057,971  | 593,753    | iou<0.6  |
| 10  | Kazakh Junior Horde                    | authored polys                   | Kazakh Khanate             | cliopatria | name     | 0.203 | 0.648    | 732,376    | 583,612    | iou<0.6  |
| 11  | Cape Colony                            | authored polys                   | British Cape Colony        | cliopatria | name     | 0.000 | 0.000    | 470,722    | 470,722    | iou<0.6  |
| 12  | Kazakh Middle Horde                    | authored polys                   | Kazakh Khanate             | cliopatria | name     | 0.376 | 0.985    | 728,059    | 454,474    | iou<0.6  |
| 13  | Durrani Afghanistan                    | countries union + authored polys | Durrani Empire             | cliopatria | geometry | 0.501 | 0.968    | 805,013    | 401,847    | iou<0.6  |
| 14  | Madras Presidency (East India Company) | authored polys                   | British East India Company | cliopatria | geometry | 0.387 | 0.860    | 626,998    | 384,222    | iou<0.6  |
| 15  | Rupert's Land                          | authored polys                   | Rupert's Land              | ohm        | name     | 0.245 | 0.953    | 483,258    | 365,064    | iou<0.6  |

## Polities with no match

- Antarctica — modern countries union, 12,236,288 km², 66556 cells
- Benin Empire — authored polys, 24,826 km², 31 cells
- Borgu (Bariba) states — authored polys, 27,707 km², 38 cells
- Buganda — authored polys, 55,023 km², 70 cells
- Bunyoro-Kitara — authored polys, 58,402 km², 76 cells
- Canary Islands — authored polys, 60,271 km², 0 cells (below grid)
- Dagbon — authored polys, 24,580 km², 28 cells
- Emirate of Brakna — authored polys, 31,636 km², 32 cells
- Emirate of Harar — authored polys, 17,411 km², 23 cells
- Geledi Sultanate — authored polys, 37,413 km², 52 cells
- Guadeloupe — authored polys, 4,899 km², 0 cells (below grid)
- Igala — authored polys, 15,834 km², 21 cells
- Imamate of Futa Jallon — authored polys, 66,085 km², 85 cells
- Kaarta — authored polys, 47,321 km², 62 cells
- Kazembe (Lunda-Chitapangwa) — authored polys, 75,541 km², 102 cells
- Kingdom of Kaffa — authored polys, 33,397 km², 43 cells
- Kingdom of Tahiti — authored polys, 4,913 km², 0 cells (below grid)
- Kong Empire — authored polys, 64,631 km², 84 cells
- Kuba Kingdom — authored polys, 77,851 km², 102 cells
- Loango — authored polys, 48,121 km², 62 cells
- Luba Empire — authored polys, 167,331 km², 222 cells
- Lunda Empire — authored polys, 255,401 km², 333 cells
- Martinique — authored polys, 2,035 km², 0 cells (below grid)
- Moorish emirates of Adrar & Tagant — authored polys, 86,279 km², 116 cells
- Mossi kingdoms — authored polys, 108,177 km², 143 cells
- Mthethwa Paramountcy — authored polys, 38,425 km², 53 cells
- Ngwane (proto-Swazi) — authored polys, 24,717 km², 36 cells
- Ryukyu Kingdom — authored polys, 54,485 km², 0 cells (below grid)
- Shambaa (Usambara) — authored polys, 11,404 km², 16 cells
- Tio (Makoko) — authored polys, 96,599 km², 126 cells
- Tonga — authored polys, 39,746 km², 0 cells (below grid)

## Reference features with no match

- cliopatria: Sultanate of Maguindanao
- cliopatria: Sultanate of Sambas
- cliopatria: Sultanate of Jambi
- cliopatria: Principality of Liechtenstein
- cliopatria: Sultanate of Kutai Kartanegara
- cliopatria: Danish Gold Coast
- cliopatria: Emirate of Kuwait
- cliopatria: Dutch Gold Coast
- cliopatria: Septinsular Republic
- cliopatria: French India
- cliopatria: British Cape Colony
- cliopatria: Danish India
- cliopatria: British Empire
- cliopatria: House of Khalifa
- ohm: Gibraltar
- ohm: Isle of Man
- ohm: Dansk Vestindien
- ohm: Republica de' Cošpäja
- ohm: Malta Protectorate
- ohm: Ἑπτάνησος Πολιτεία
- ohm: Guernsey
- ohm: Jersey
- ohm: Danish Gold Coast
- ohm: British Arctic Territories
- ohm: North-West Territories
- ohm: Walvis Bay Colony
- ohm: Île de France
- ohm: Colony of Bermuda
- ohm: Cayman Islands
- ohm: Colony of Barbados
- ohm: Colony of Dominica
- ohm: Colony of Grenada
- ohm: British Leeward Islands
- ohm: Colony of Saint Lucia
- ohm: Colony of St Vincent and the Grenadines
- ohm: Colony of Tobago
- ohm: Couto Misto
- ohm: Saint Helena Colony
- ohm: San Marino
- ohm: Posessiones Españoles del Golfo de Guinea
- ohm: Colonia del Sacramento
- ohm: Pat a Pangampong sa Ranao
- ohm: Kasultanan nu Magindanaw
- ohm: Colonie de la Guadeloupe
- ohm: Sultanate of Maore
- ohm: Sultanate of Ndzuwani
- ohm: La Réunion
- ohm: ދިވެހިރާއްޖެ
- ohm: Wuuli Mansa Banko
- ohm: (unnamed ohm #130)
- ohm: سلطنة الحواشب
- ohm: سلطنة لحج
- ohm: Kahlur Kingdom
- ohm: Capitania do Funchal
- ohm: Capitania de Porto Santo
- ohm: Capitania de Machico
- ohm: Capitania Geral dos Açores
- ohm: Portuguese São Tomé and Príncipe
- ohm: Forte de São João Baptista de Ajudá
- ohm: Svenska Sankt Barthélemy

## All flagged polities

| Polity                                 | Region         | Geometry source                  | Matched feature                                      | IoU   | Coverage | Area km²   | Flags                |
| -------------------------------------- | -------------- | -------------------------------- | ---------------------------------------------------- | ----- | -------- | ---------- | -------------------- |
| Antarctica                             | antarctica     | modern countries union           | —                                                    | —     | —        | 12,236,288 | no-match             |
| Tibet                                  | south-asia     | authored polys                   | Qing Dynasty                                         | 0.083 | 0.984    | 1,166,318  | iou<0.6              |
| Dutch East Indies — Eastern isles      | southeast-asia | authored polys                   | Nederlands-Indië                                     | 0.067 | 0.843    | 1,131,641  | iou<0.6              |
| Regency of Tripoli                     | africa         | authored polys                   | Karamanli Dynasty                                    | 0.067 | 0.067    | 1,074,687  | iou<0.6              |
| Ottoman Empire                         | mena           | countries union + authored polys | Ottoman Empire                                       | 0.595 | 0.850    | 2,368,246  | iou<0.6              |
| Ottoman Egypt                          | mena           | authored polys                   | دولتْ علیّه عثمانیّه                                    | 0.178 | 0.783    | 1,129,893  | iou<0.6              |
| Bengal Presidency (East India Company) | south-asia     | authored polys                   | Company Raj                                          | 0.396 | 0.464    | 1,321,141  | iou<0.6              |
| Peru                                   | latin-america  | authored polys                   | Virreinato del Perú                                  | 0.240 | 0.965    | 973,661    | iou<0.6              |
| Regency of Algiers                     | africa         | authored polys                   | دولة الجزائر                                         | 0.439 | 0.442    | 1,057,971  | iou<0.6              |
| Kazakh Junior Horde                    | central-asia   | authored polys                   | Kazakh Khanate                                       | 0.203 | 0.648    | 732,376    | iou<0.6              |
| Cape Colony                            | africa         | authored polys                   | British Cape Colony                                  | 0.000 | 0.000    | 470,722    | iou<0.6              |
| Kazakh Middle Horde                    | central-asia   | authored polys                   | Kazakh Khanate                                       | 0.376 | 0.985    | 728,059    | iou<0.6              |
| Durrani Afghanistan                    | south-asia     | countries union + authored polys | Durrani Empire                                       | 0.501 | 0.968    | 805,013    | iou<0.6              |
| Madras Presidency (East India Company) | south-asia     | authored polys                   | British East India Company                           | 0.387 | 0.860    | 626,998    | iou<0.6              |
| Rupert's Land                          | north-america  | authored polys                   | Rupert's Land                                        | 0.245 | 0.953    | 483,258    | iou<0.6              |
| Maratha Empire                         | south-asia     | authored polys                   | Maratha Empire                                       | 0.565 | 0.935    | 720,240    | iou<0.6              |
| Omani Empire                           | mena           | countries union + authored polys | Sultanate of Oman                                    | 0.223 | 0.237    | 397,504    | iou<0.6              |
| Khanate of Bukhara                     | central-asia   | authored polys                   | Emirate of Bukhara                                   | 0.070 | 0.146    | 291,668    | iou<0.6              |
| Fezzan (Awlad Sulayman)                | africa         | authored polys                   | دولتْ علیّه عثمانیّه                                    | 0.035 | 0.588    | 278,762    | iou<0.6              |
| Hyderabad                              | south-asia     | authored polys                   | Maratha Empire                                       | 0.143 | 0.595    | 305,461    | iou<0.6              |
| Lunda Empire                           | africa         | authored polys                   | —                                                    | —     | —        | 255,401    | no-match             |
| Lower Canada                           | north-america  | authored polys                   | Province of Lower Canada                             | 0.252 | 0.837    | 328,418    | iou<0.6              |
| Rozvi Empire                           | africa         | authored polys                   | Capitania-Geral de Moçambique, Sofala e Rios de Sena | 0.007 | 0.031    | 233,940    | iou<0.6              |
| Siam                                   | southeast-asia | modern countries union           | Rattanakosin Kingdom Mandala                         | 0.590 | 0.944    | 511,939    | iou<0.6              |
| Newfoundland                           | north-america  | authored polys                   | Newfoundland Colony                                  | 0.366 | 0.384    | 328,956    | iou<0.6              |
| Portuguese Mozambique                  | africa         | authored polys                   | Capitania-Geral de Moçambique, Sofala e Rios de Sena | 0.337 | 0.916    | 307,454    | iou<0.6              |
| Khanate of Kalat                       | south-asia     | authored polys                   | Khanate of Kalat                                     | 0.228 | 0.358    | 244,002    | iou<0.6              |
| Ethiopian Empire                       | africa         | authored polys                   | Ethiopian Empire                                     | 0.522 | 0.556    | 385,286    | iou<0.6              |
| Funj Sultanate                         | africa         | authored polys                   | Funj Sultanate                                       | 0.422 | 0.884    | 316,456    | iou<0.6              |
| Khanate of Khiva                       | central-asia   | authored polys                   | Khanate of Khiva                                     | 0.321 | 0.963    | 252,026    | iou<0.6              |
| Luba Empire                            | africa         | authored polys                   | —                                                    | —     | —        | 167,331    | no-match             |
| Berbice–Demerara–Essequibo             | latin-america  | modern countries union           | Colony of Berbice                                    | 0.210 | 0.211    | 210,761    | iou<0.6              |
| Lozi (Luyana) kingdom                  | africa         | authored polys                   | Capitania-Geral de Moçambique, Sofala e Rios de Sena | 0.023 | 0.141    | 148,405    | iou<0.6              |
| Spanish Florida                        | north-america  | authored polys                   | Nueva España                                         | 0.016 | 1.000    | 139,461    | iou<0.6              |
| Rajput states                          | south-asia     | authored polys                   | Rajputana                                            | 0.525 | 0.760    | 281,431    | iou<0.6              |
| Upper Canada                           | north-america  | authored polys                   | Province of Upper Canada                             | 0.302 | 0.729    | 186,249    | iou<0.6              |
| Sikh Empire                            | south-asia     | authored polys                   | Sikh Empire                                          | 0.282 | 0.292    | 180,062    | iou<0.6              |
| Ahom Kingdom (Assam)                   | south-asia     | authored polys                   | འབྲུག་རྒྱལ་ཁབ།                                           | 0.175 | 0.199    | 153,742    | iou<0.6              |
| Dutch East Indies — West Sumatra coast | southeast-asia | authored polys                   | Nederlands-Indië                                     | 0.043 | 0.990    | 128,250    | iou<0.6              |
| Kanem–Bornu Empire                     | africa         | authored polys                   | Bornu Empire                                         | 0.506 | 0.819    | 235,387    | iou<0.6              |
| Mossi kingdoms                         | africa         | authored polys                   | —                                                    | —     | —        | 108,177    | no-match             |
| Russian Transcaucasia                  | mena           | authored polys                   | Kingdom of Imereti                                   | 0.103 | 0.103    | 118,515    | iou<0.6              |
| Hausa states                           | africa         | authored polys                   | دولة الخلافة في بلاد السودان                         | 0.376 | 0.921    | 167,222    | iou<0.6              |
| Wadai Sultanate                        | africa         | authored polys                   | Wadai Empire                                         | 0.347 | 0.726    | 151,881    | iou<0.6              |
| Dutch East Indies — Java & Madura      | southeast-asia | authored polys                   | Dutch East Indies                                    | 0.349 | 0.701    | 149,417    | iou<0.6              |
| Tio (Makoko)                           | africa         | authored polys                   | —                                                    | —     | —        | 96,599     | no-match             |
| Portuguese Angola                      | africa         | authored polys                   | África Ocidental Portuguesa                          | 0.535 | 0.992    | 206,086    | iou<0.6              |
| Sultanate of Palembang                 | southeast-asia | authored polys                   | Sultanate of Palembang                               | 0.119 | 0.174    | 106,932    | iou<0.6              |
| Caucasian khanates (Qajar sphere)      | mena           | authored polys                   | Iran                                                 | 0.059 | 1.000    | 99,854     | iou<0.6              |
| Majeerteen & Warsangali sultanates     | africa         | authored polys                   | 𐒈𐒚𐒐𐒆𐒖𐒒𐒖𐒆𐒆𐒖 𐒑𐒖𐒃𐒜𐒇𐒂𐒜𐒒                                  | 0.238 | 0.377    | 119,529    | iou<0.6              |
| Khanate of Kokand                      | central-asia   | authored polys                   | خان‌نشین خوقند                                       | 0.439 | 0.615    | 159,495    | iou<0.6              |
| Moorish emirates of Adrar & Tagant     | africa         | authored polys                   | —                                                    | —     | —        | 86,279     | no-match             |
| Sakalava kingdom of Menabe             | africa         | authored polys                   | Fanjakan'Imerina                                     | 0.096 | 0.987    | 92,566     | iou<0.6              |
| Cambodia                               | southeast-asia | modern countries union           | Cambodia                                             | 0.573 | 0.594    | 182,954    | iou<0.6              |
| Kuba Kingdom                           | africa         | authored polys                   | —                                                    | —     | —        | 77,851     | no-match             |
| Kazembe (Lunda-Chitapangwa)            | africa         | authored polys                   | —                                                    | —     | —        | 75,541     | no-match             |
| Mutapa remnant                         | africa         | authored polys                   | Capitania-Geral de Moçambique, Sofala e Rios de Sena | 0.012 | 0.135    | 75,464     | iou<0.6              |
| Oyo Empire                             | africa         | authored polys                   | Oyo Empire                                           | 0.313 | 0.438    | 104,727    | iou<0.6              |
| Brunei                                 | southeast-asia | authored polys                   | Sultanate of Brunei                                  | 0.121 | 0.180    | 77,074     | iou<0.6              |
| Imamate of Futa Jallon                 | africa         | authored polys                   | —                                                    | —     | —        | 66,085     | no-match             |
| Kong Empire                            | africa         | authored polys                   | —                                                    | —     | —        | 64,631     | no-match             |
| Kongo Kingdom                          | africa         | authored polys                   | Kingdom of Kongo                                     | 0.344 | 0.496    | 97,081     | iou<0.6              |
| Sultanate of Pontianak                 | southeast-asia | authored polys                   | Pontianak Kadriyah Sultanate                         | 0.135 | 0.135    | 72,562     | iou<0.6              |
| Canary Islands                         | africa         | authored polys                   | —                                                    | —     | —        | 60,271     | no-match, below-grid |
| Bunyoro-Kitara                         | africa         | authored polys                   | —                                                    | —     | —        | 58,402     | no-match             |
| Emirate of Trarza                      | africa         | authored polys                   | إمامة فوتة تورو                                      | 0.064 | 0.111    | 61,493     | iou<0.6              |
| Bagirmi                                | africa         | authored polys                   | Bornu Empire                                         | 0.147 | 0.802    | 65,620     | iou<0.6              |
| Buganda                                | africa         | authored polys                   | —                                                    | —     | —        | 55,023     | no-match             |
| Ryukyu Kingdom                         | east-asia      | authored polys                   | —                                                    | —     | —        | 54,485     | no-match, below-grid |
| Bamana Empire of Ségou                 | africa         | authored polys                   | Bamana Empire                                        | 0.163 | 0.383    | 61,327     | iou<0.6              |
| Sultanate of Banjarmasin               | southeast-asia | authored polys                   | Sultanate of Banjar                                  | 0.060 | 0.600    | 53,314     | iou<0.6              |
| Loango                                 | africa         | authored polys                   | —                                                    | —     | —        | 48,121     | no-match             |
| Kaarta                                 | africa         | authored polys                   | —                                                    | —     | —        | 47,321     | no-match             |
| Belgrade Pashalik (Serbia)             | europe         | authored polys                   | Ottoman Empire                                       | 0.018 | 0.906    | 47,819     | iou<0.6              |
| Aussa Sultanate                        | africa         | authored polys                   | Ethiopian Empire                                     | 0.005 | 0.032    | 46,817     | iou<0.6              |
| Kingdom of Vientiane                   | southeast-asia | authored polys                   | Kingdom of Vientiane                                 | 0.380 | 0.921    | 74,219     | iou<0.6              |
| Wolof states                           | africa         | authored polys                   | Kajoor                                               | 0.257 | 0.257    | 59,766     | iou<0.6              |
| Holy Roman Empire minor states         | europe         | authored polys                   | Holy Roman Empire Minor States                       | 0.373 | 0.645    | 70,023     | iou<0.6              |
| Sultanate of Sulu                      | southeast-asia | authored polys                   | Sultanate of Sulu                                    | 0.148 | 1.000    | 48,186     | iou<0.6              |
| Mandara & Kotoko states                | africa         | authored polys                   | Bornu Empire                                         | 0.144 | 1.000    | 47,676     | iou<0.6              |
| Awadh                                  | south-asia     | authored polys                   | Awadh                                                | 0.253 | 0.532    | 54,050     | iou<0.6              |
| Tonga                                  | oceania        | authored polys                   | —                                                    | —     | —        | 39,746     | no-match, below-grid |
| Electorate of Bavaria                  | europe         | authored polys                   | Duchy of Bavaria                                     | 0.539 | 0.584    | 84,297     | iou<0.6              |
| Mthethwa Paramountcy                   | africa         | authored polys                   | —                                                    | —     | —        | 38,425     | no-match             |
| Geledi Sultanate                       | africa         | authored polys                   | —                                                    | —     | —        | 37,413     | no-match             |
| Sakalava kingdom of Boina              | africa         | authored polys                   | Fanjakan'Imerina                                     | 0.006 | 1.000    | 37,286     | iou<0.6              |
| Kingdom of Mysore                      | south-asia     | authored polys                   | Kingdom of Coorg                                     | 0.098 | 0.098    | 39,003     | iou<0.6              |
| Kingdom of Luang Prabang               | southeast-asia | authored polys                   | Kingdom of Luang Phrabang                            | 0.314 | 0.970    | 49,356     | iou<0.6              |
| Kingdom of Kaffa                       | africa         | authored polys                   | —                                                    | —     | —        | 33,397     | no-match             |
| Ashanti Empire                         | africa         | authored polys                   | Ashanti Empire                                       | 0.291 | 1.000    | 45,523     | iou<0.6              |
| Cis-Sutlej Sikh misls                  | south-asia     | authored polys                   | Mughal Empire                                        | 0.064 | 0.654    | 34,429     | iou<0.6              |
| Emirate of Brakna                      | africa         | authored polys                   | —                                                    | —     | —        | 31,636     | no-match             |
| Kaabu Empire                           | africa         | authored polys                   | Cabo Verde Português                                 | 0.226 | 0.339    | 40,760     | iou<0.6              |
| Electorate of Hanover                  | europe         | authored polys                   | Kingdom of Hanover                                   | 0.435 | 0.478    | 54,434     | iou<0.6              |
| Johor–Riau–Lingga Sultanate            | southeast-asia | authored polys                   | Sultanate of Johor                                   | 0.040 | 0.909    | 31,279     | iou<0.6              |
| Betsileo                               | africa         | authored polys                   | Fanjakan'Imerina                                     | 0.051 | 1.000    | 30,063     | iou<0.6              |
| Ankole                                 | africa         | authored polys                   | Ubwami bw'u Rwanda                                   | 0.023 | 0.051    | 28,871     | iou<0.6              |
| Borgu (Bariba) states                  | africa         | authored polys                   | —                                                    | —     | —        | 27,707     | no-match             |
| Merina Kingdom                         | africa         | authored polys                   | Merina Kingdom                                       | 0.436 | 0.971    | 49,077     | iou<0.6              |
| Karagwe                                | africa         | authored polys                   | Ubwami bw'u Rwanda                                   | 0.179 | 0.333    | 32,623     | iou<0.6              |
| Kingdom of Travancore                  | south-asia     | authored polys                   | Company Raj                                          | 0.018 | 0.875    | 27,052     | iou<0.6              |
| Nupe                                   | africa         | authored polys                   | دولة الخلافة في بلاد السودان                         | 0.064 | 0.868    | 28,273     | iou<0.6              |
| Gonja                                  | africa         | authored polys                   | Ashanti Empire                                       | 0.058 | 0.333    | 27,863     | iou<0.6              |
| Manipur (Meitei kingdom)               | south-asia     | authored polys                   | Manipur Kingdom                                      | 0.449 | 0.463    | 46,713     | iou<0.6              |
| Matsumae domain                        | east-asia      | authored polys                   | Tokugawa Shogunate                                   | 0.031 | 0.680    | 26,421     | iou<0.6              |
| Kingdom of Champasak                   | southeast-asia | authored polys                   | Kingdom of Champasak                                 | 0.293 | 0.480    | 36,058     | iou<0.6              |
| Benin Empire                           | africa         | authored polys                   | —                                                    | —     | —        | 24,826     | no-match             |
| Ngwane (proto-Swazi)                   | africa         | authored polys                   | —                                                    | —     | —        | 24,717     | no-match             |
| Dagbon                                 | africa         | authored polys                   | —                                                    | —     | —        | 24,580     | no-match             |
| Kebbi                                  | africa         | authored polys                   | دولة الخلافة في بلاد السودان                         | 0.056 | 0.853    | 25,205     | iou<0.6              |
| Sokoto Caliphate (nascent)             | africa         | authored polys                   | دولة الخلافة في بلاد السودان                         | 0.009 | 0.156    | 23,652     | iou<0.6              |
| Sultanate of Perak                     | southeast-asia | authored polys                   | Sultanate of Perak                                   | 0.382 | 0.722    | 35,493     | iou<0.6              |
| Imamate of Futa Toro                   | africa         | authored polys                   | إمامة فوتة تورو                                      | 0.405 | 0.640    | 35,083     | iou<0.6              |
| Sultanate of Patani                    | southeast-asia | authored polys                   | Rattanakosin Kingdom                                 | 0.034 | 0.905    | 19,846     | iou<0.6              |
| Haiti                                  | latin-america  | modern countries union           | Empire d'Haïti                                       | 0.343 | 1.000    | 28,626     | iou<0.6              |
| Khasso                                 | africa         | authored polys                   | Boundou                                              | 0.021 | 0.042    | 18,336     | iou<0.6              |
| Emirate of Harar                       | africa         | authored polys                   | —                                                    | —     | —        | 17,411     | no-match             |
| Igala                                  | africa         | authored polys                   | —                                                    | —     | —        | 15,834     | no-match             |
| Electorate of Baden                    | europe         | authored polys                   | Electorate of Baden                                  | 0.273 | 0.300    | 20,719     | iou<0.6              |
| Sunanate of Surakarta                  | southeast-asia | authored polys                   | Surakarta Sunanate                                   | 0.217 | 0.217    | 18,584     | iou<0.6              |
| Kingdom of Dahomey                     | africa         | authored polys                   | Danhɔmɛ                                              | 0.375 | 0.500    | 22,518     | iou<0.6              |
| Kingdom of Imereti                     | mena           | authored polys                   | Kingdom of Imereti                                   | 0.289 | 0.344    | 19,727     | iou<0.6              |
| Ndwandwe                               | africa         | authored polys                   | Capitania-Geral de Moçambique, Sofala e Rios de Sena | 0.001 | 0.050    | 13,753     | iou<0.6              |
| Sultanate of Kelantan                  | southeast-asia | authored polys                   | Kelantan                                             | 0.407 | 0.407    | 22,883     | iou<0.6              |
| Bombay Presidency (East India Company) | south-asia     | authored polys                   | मराठा साम्राज्य                                        | 0.004 | 0.857    | 12,943     | iou<0.6              |
| Mughal Empire                          | south-asia     | authored polys                   | Mughal Empire                                        | 0.023 | 0.667    | 12,542     | iou<0.6              |
| Electorate of Württemberg              | europe         | authored polys                   | Electorate of Württemberg                            | 0.250 | 0.313    | 16,311     | iou<0.6              |
| Electorate of Saxony                   | europe         | authored polys                   | Electorate of Saxony                                 | 0.467 | 0.814    | 22,286     | iou<0.6              |
| Ngoyo & Kakongo                        | africa         | authored polys                   | Kingdom of Kakongo                                   | 0.240 | 0.273    | 15,394     | iou<0.6              |
| Shambaa (Usambara)                     | africa         | authored polys                   | —                                                    | —     | —        | 11,404     | no-match             |
| Sultanate of Terengganu                | southeast-asia | authored polys                   | Sultanate of Terengganu                              | 0.481 | 0.565    | 21,984     | iou<0.6              |
| Sultanate of Banten                    | southeast-asia | authored polys                   | Sultanate of Banten                                  | 0.014 | 0.250    | 11,006     | iou<0.6              |
| Gyaman (Abron)                         | africa         | authored polys                   | Ashanti Empire                                       | 0.054 | 0.786    | 11,465     | iou<0.6              |
| Hesse-Kassel                           | europe         | authored polys                   | Electorate of Hesse                                  | 0.447 | 0.525    | 18,728     | iou<0.6              |
| Kingdom of Hawaiʻi                     | oceania        | authored polys                   | Kingdom of Hawaï'i                                   | 0.583 | 0.778    | 22,656     | iou<0.6              |
| Antankarana                            | africa         | authored polys                   | Fanjakan'Imerina                                     | 0.015 | 1.000    | 9,564      | iou<0.6              |
| Kingdom of Etruria                     | europe         | authored polys                   | Kingdom of Etruria                                   | 0.435 | 0.714    | 16,316     | iou<0.6              |
| Sultanate of Yogyakarta                | southeast-asia | authored polys                   | Sultan of Yogyakarta                                 | 0.250 | 0.250    | 11,392     | iou<0.6              |
| Kingdom of Sikkim                      | south-asia     | authored polys                   | འབྲུག་རྒྱལ་ཁབ།                                           | 0.024 | 0.200    | 7,309      | iou<0.6              |
| Hesse-Darmstadt                        | europe         | authored polys                   | Electorate of Hesse                                  | 0.079 | 0.231    | 7,323      | iou<0.6              |
| Kingdom of Tahiti                      | oceania        | authored polys                   | —                                                    | —     | —        | 4,913      | no-match, below-grid |
| Guadeloupe                             | latin-america  | authored polys                   | —                                                    | —     | —        | 4,899      | no-match, below-grid |
| Rhodanic Republic (Valais)             | europe         | authored polys                   | République du Valais                                 | 0.467 | 0.538    | 7,489      | iou<0.6              |
| Île Bourbon (Réunion)                  | africa         | authored polys                   | La Réunion                                           | 0.000 | 0.000    | 3,282      | iou<0.6, below-grid  |
| Île de France (Mauritius)              | africa         | authored polys                   | Île de France                                        | 0.000 | 0.000    | 3,082      | iou<0.6, below-grid  |
| Republic of Ragusa                     | europe         | authored polys                   | Republic of Ragusa                                   | 0.429 | 0.429    | 4,307      | iou<0.6              |
| Martinique                             | latin-america  | authored polys                   | —                                                    | —     | —        | 2,035      | no-match, below-grid |
| Kingdom of Kauaʻi & Niʻihau            | oceania        | authored polys                   | Ke Aupuni Hawaiʻi                                    | 0.038 | 1.000    | 2,009      | iou<0.6              |
| Mombasa (Mazrui)                       | africa         | authored polys                   | Sultanate of Oman                                    | 0.008 | 0.500    | 1,600      | iou<0.6              |

## Caveats

- **Cliopatria shapes are hand-drawn atlas polygons.** Coastlines and inland borders are generalised, so a shape may be systematically offset from the modern base geometry even where the historical claim agrees.
- **OHM is crowd-traced and heterogeneous.** Precision, completeness and overlap vary by region and contributor; multilingual names and duplicate relations are normal.
- **0.25° quantisation.** Each cell is ~27.8 km at the equator; small polities (Ragusa, Andorra, Liechtenstein, Pacific atolls) can fall below one cell and are reported as `no-match`/`below-grid` rather than scored.
- **Africa is sparse in both references.** Large parts of the interior are unrepresented, so African no-match results reflect reference coverage at least as much as our borders.
- **Ranking bias.** `area × (1 − IoU)` favours large polities; a large polity with a partially overlapping reference shape outranks a small polity with no reference at all.
- **IoU is not a correctness verdict.** Both references are interpretations of 1804; a low IoU flags a review candidate, not necessarily an error in our map.
- **Name-only matches with IoU 0** point at reference defects as often as ours: Cliopatria’s `British Cape Colony` polygon sits at 13°W, 8°N, and its `Île de France`/`La Réunion` equivalents fall below one grid cell.
- **Antarctica has no reference counterpart** (Terra Australis was unexplored in 1804); it is scored as a no-match from its modern outline and dominates the ranking by area alone.
