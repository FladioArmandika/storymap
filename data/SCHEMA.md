# Per-chapter extraction schema

Write one file per chapter: `data/extract/NN.json` (NN = two-digit chapter number). Valid JSON, no comments.

```json
{
  "chapter": 1,
  "title": "Jonathan Harker's Journal",
  "narrators": ["jonathan-harker"],
  "dateStart": "05-03",            // MM-DD of first dated entry in chapter (story year unstated; ignore year). null if none
  "dateEnd": "05-05",
  "summary": "One sentence, max 25 words, only what happens in THIS chapter.",
  "characters": [
    { "id": "jonathan-harker", "name": "Jonathan Harker",
      "aliases": ["Jonathan", "Mr. Harker"],   // every way the text refers to them in this chapter
      "blurb": "max 12 words, as known by end of this chapter",
      "onPage": true }                          // false = only mentioned/referred to
  ],
  "places": [
    { "id": "bistritz", "name": "Bistritz", "lat": 47.136, "lon": 24.491,
      "kind": "town" }                          // city | town | building | landmark | ship | region
  ],
  "movements": [                                // where on-page characters physically are, in story order
    { "character": "jonathan-harker", "place": "munich", "date": "05-01", "order": 1 }
  ],
  "relationships": [                            // pairs with a meaningful bond visible or established in this chapter
    { "a": "jonathan-harker", "b": "mina-murray", "type": "engaged",
      "note": "max 10 words", "status": "new" }  // new | changed | ongoing
  ],
  "events": [
    { "date": "05-05", "place": "castle-dracula", "characters": ["jonathan-harker","dracula"],
      "text": "max 14 words", "weight": 3 }     // weight 1 minor, 2 notable, 3 major plot beat
  ],
  "states": [                                    // only when a character's condition changes
    { "character": "lucy-westenra", "state": "bitten", "note": "max 10 words" }
  ]                                              // state: alive | bitten | turning | undead | dead | destroyed
}
```

Relationship `type` vocabulary: family, engaged, married, friend, suitor, colleague, mentor, ally, enemy, prey, servant, rival.

## Canonical IDs (reuse exactly; invent new kebab-case ids only for anyone/anything not listed)

Characters: jonathan-harker, mina-murray (also "Mina Harker" after marriage: SAME id), lucy-westenra, mrs-westenra, dracula (also "the Count", "Count de Ville", the wolf/bat/mist forms when clearly him), abraham-van-helsing, john-seward, arthur-holmwood (also "Lord Godalming"), quincey-morris, renfield, peter-hawkins, the-three-women (the brides at the castle, treat as one group character), mr-swales, captain-of-demeter, sister-agatha, mrs-harker is NOT a separate id.

Places (use these coordinates): munich 48.137,11.575; budapest 47.498,19.040; klausenburg 46.770,23.590; bistritz 47.136,24.491; borgo-pass 47.283,25.033; castle-dracula 47.30,25.10; whitby 54.486,-0.615; london 51.507,-0.128; purfleet 51.482,0.237; carfax 51.484,0.242 (Dracula's estate at Purfleet); seward-asylum 51.486,0.236; hillingham 51.590,-0.200 (Westenra house); exeter 50.718,-3.533; piccadilly 51.507,-0.142 (Dracula's house); mile-end 51.525,-0.035; bermondsey 51.498,-0.063; varna 43.214,27.914; galatz 45.435,28.008; demeter (the ship; give lat/lon of where it is in the chapter); czarina-catherine (ship, same rule); vienna 48.208,16.373; paris 48.857,2.352.
