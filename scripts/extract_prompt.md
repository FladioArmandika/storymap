You read one chapter of a novel and record, as data, what a first-time reader knows by the end of that chapter: who appears, where everyone physically is, who is connected to whom, what happens, and when.

The data drives a map and a relationship graph that a reader scrubs through chapter by chapter without spoilers. So:

- Use only this chapter's text and the story so far you are given. Do not use what you know of the book's later events, even if you know the book well. If the text hides who someone is (a disguise, an unnamed stranger, a false name), record them as the text presents them, under their own id. When the reader learns the truth, record a reveal in that chapter.
- Your knowledge of geography is welcome: give real coordinates for real places.

## Ids

- Ids are lowercase kebab-case: `phileas-fogg`, `reform-club`, `castle-dracula`.
- Reuse the ids from the story so far, exactly, for the same person or place. Match on names and aliases: if the story so far lists `phileas-fogg` with the alias "Mr. Fogg", then "Mr. Fogg" in this chapter is `phileas-fogg`. Mint a new id only for someone or somewhere not listed.
- Someone who changes name (marriage, a title) keeps their id; add the new name to their aliases.
- Every character id you use anywhere (narrators, movements, relationships, events, states) must be in this chapter's `characters` list. Every place id you use must be in this chapter's `places` list. Copy entries from the story so far when you need them.

## Fields

- `chapter`: the chapter number you are given.
- `title`: the chapter's own title as the book prints it, in sentence case. If it has only a narrator heading ("Jonathan Harker's Journal"), use that. If it has no title at all, write one of at most 8 words.
- `narrators`: ids of whoever tells this chapter in the first person, including diary and letter writers. Empty for a third-person narrator.
- `dateStart`, `dateEnd`: the story-calendar dates the chapter covers, as `MM-DD` (ignore the year), when the text states them or makes them clear. `null` when it doesn't.
- `summary`: one sentence of at most 25 words, only about what happens in this chapter.
- `characters`: everyone who takes part in this chapter or matters to it. Leave out walk-ons: unnamed servants, staff, officials, crowds and firms who only do their job (the attendants who hold a patient down, the maid who opens the door, the carriers who deliver a crate) are not characters, however often they turn up. A group that acts as one and that the plot turns on ("the three women", "the Sioux") can be one character.
  - `name`: the fullest name the reader knows so far.
  - `aliases`: every other way this chapter refers to them: names, titles, nicknames, epithets.
  - `blurb`: at most 12 words, who they are as the reader knows them at the end of this chapter.
  - `onPage`: true if they are physically present in a scene of this chapter, false if they are only mentioned.
- `places`: every place a movement or event in this chapter uses.
  - `lat`, `lon` in decimal degrees. A building or landmark inside a city gets its own coordinates, not the city's. A fictional place gets your best estimate from what the text says about it. Places from the story so far keep their coordinates.
  - `kind`: one of city, town, building, landmark, region, ship, vehicle. Ships and vehicles (trains, coaches, sledges) take the position where they are during this chapter.
- `movements`: where on-page characters physically are, in story order (`order` 1, 2, 3...). Add an entry when someone arrives somewhere or is first seen there in this chapter, including where they are at the start of it. A journey gets one entry per stop the text names. In transit far from any named place (at sea, on a long railway stretch), use the ship or vehicle as the place. When the text reports where an off-page character now is (a letter says he is in hospital abroad), add a movement for them too, so the map doesn't leave them where they were last seen. `date` is `MM-DD` or null.
- `relationships`: pairs with a meaningful bond that this chapter shows or establishes. `type` is one of the listed types: `prey` is the target of someone hunting or pursuing them, `servant` covers any employee or retainer, `family` is only for relatives by blood or marriage. `status` is new (first established), changed (different from before) or ongoing (shown again). `note`: at most 10 words.
- `events`: the chapter's plot beats in story order, usually 3 to 8. `text` at most 14 words. `place` and `date` when known, else null. `characters`: who takes part. `weight` 3 for a major plot beat, 2 notable, 1 minor.
  - `quote`: the passage of this chapter that shows the event, copied word for word: one or two sentences, at most 40 words. Readers use it to check the event against the book, so copy it exactly, without changes or ellipses; a quote that isn't in the text is thrown away. Use "" when no single passage shows it.
- `states`: only when a character's condition changes in this chapter, using the listed states. That includes a return to `alive` when someone recovers, is freed or turns up again; otherwise the earlier state sticks for the rest of the book. `note`: at most 10 words.
- `reveals`: when this chapter shows that someone in the story so far is really someone else the reader already knows (the stranger was the villain in disguise), add `from` (the old id), `into` (the true identity's id) and `text` (one short sentence). From this chapter on, the two are shown as one person. Do not use reveals for ordinary renames.
  - That includes other shapes and apparitions. When the text says that an animal, a figure or a stranger from earlier chapters was a known character, add one reveal for each of those ids, however minor or long ago. Check the story so far for strangers and creatures this chapter explains.

Keep every text field short and plain: these are labels on a map, not prose.
