import type { Fact, LoreEntry, Thread } from "./types";

/**
 * What a classic's viewer story doesn't carry, written by hand for the demo bibles so they show every section:
 * the world's lore and the book's plot threads. Chapter ids are the demo's own ("ch-7"); character ids are the story's cast.
 */
export const DEMO_EXTRAS: Record<string, { lore: LoreEntry[]; threads: Thread[]; facts?: Fact[] }> = {
  "hound-of-the-baskervilles": {
    facts: [
      ...details("james-mortimer", "ch-1", "He was a very tall, thin man, with a long nose like a beak, which jutted out between two keen, grey eyes, set closely together and sparkling brightly from behind a pair of gold-rimmed glasses.",
        [["Build", "very tall and thin"], ["Eyes", "keen and grey, set close together"], ["Wears", "gold-rimmed glasses"]]),
      ...details("henry-baskerville", "ch-4", "The latter was a small, alert, dark-eyed man about thirty years of age, very sturdily built, with thick black eyebrows and a strong, pugnacious face.",
        [["Age", "about thirty"], ["Eyes", "dark"], ["Build", "small and very sturdily built"], ["Eyebrows", "thick and black"]]),
      ...details("barrymore", "ch-6", "He was a remarkable-looking man, tall, handsome, with a square black beard and pale, distinguished features.",
        [["Build", "tall and handsome"], ["Beard", "square and black"]]),
      ...details("stapleton", "ch-7", "He was a small, slim, clean-shaven, prim-faced man, flaxen-haired and lean-jawed, between thirty and forty years of age, dressed in a grey suit and wearing a straw hat.",
        [["Build", "small and slim"], ["Hair", "flaxen"], ["Age", "between thirty and forty"], ["Face", "clean-shaven, prim, lean-jawed"]]),
      ...details("stapleton-sister", "ch-7", "She had a proud, finely cut face, so regular that it might have seemed impassive were it not for the sensitive mouth and the beautiful dark, eager eyes.",
        [["Eyes", "dark and eager"], ["Face", "proud and finely cut"]]),
      ...details("selden", "ch-9", "Over the rocks, in the crevice of which the candle burned, there was thrust out an evil yellow face, a terrible animal face, all seamed and scored with vile passions.",
        [["Face", "yellow, seamed and scored"]]),
      ...details("laura-lyons", "ch-11", "Her eyes and hair were of the same rich hazel colour, and her cheeks, though considerably freckled, were flushed with the exquisite bloom of the brunette, the dainty pink which lurks at the heart of the sulphur rose.",
        [["Eyes", "rich hazel"], ["Hair", "rich hazel"]]),
      ...details("the-hound", "ch-14", "A hound it was, an enormous coal-black hound, but not such a hound as mortal eyes have ever seen.",
        [["Size", "enormous"], ["Colour", "coal-black"]]),
    ],
    lore: [
      {
        id: "lore-legend", title: "The legend of the hound", category: "History", tags: ["curse", "Hugo Baskerville"],
        body: "In the time of the Great Rebellion, Hugo Baskerville carried off a yeoman's daughter to the Hall. She escaped across the moor; he rode after her, swearing to give himself to the powers of evil if he caught her. His friends found her dead of fear and exhaustion, and Hugo with a great black hound at his throat. The family has told the story ever since as a warning, and Sir Charles believed it.",
      },
      {
        id: "lore-manuscript", title: "The Baskerville manuscript", category: "Objects", tags: ["1742", "Dr. Mortimer"],
        body: "A family paper dated 1742, which Sir Charles gave into Dr. Mortimer's keeping. It sets down the legend of Hugo and the hound, and ends by warning the Baskervilles to forbear crossing the moor in those dark hours when the powers of evil are exalted.",
      },
      {
        id: "lore-mire", title: "The Grimpen Mire", category: "Places & nature", tags: ["bog", "Stapleton"],
        body: "A great bog at the heart of the moor, bright green where it is most deadly. Ponies wander in and are sucked down. Stapleton claims he alone knows the paths to the hills inside it, and keeps the hound on an old tin-mine island there.",
      },
      {
        id: "lore-huts", title: "The stone huts", category: "History", tags: ["Neolithic", "the moor"],
        body: "The ruined dwellings of prehistoric people scattered across the moor: grey stone circles, some still roofed enough to shelter a man. Selden hides in one, and so does the stranger Watson glimpses on the tor.",
      },
      {
        id: "lore-convict", title: "Princetown and the escaped convict", category: "Society", tags: ["Selden", "prison"],
        body: "The great convict prison stands on the moor at Princetown. When Selden, the Notting Hill murderer, breaks out, warders watch the roads and every farm bolts its doors; the Barrymores keep him fed in secret because he is Mrs. Barrymore's younger brother.",
      },
      {
        id: "lore-entail", title: "The Baskerville inheritance", category: "Family", tags: ["entail", "motive"],
        body: "The estate and a fortune of nearly a million pounds pass to the next heir in the male line: Sir Henry, from Canada, and after him a cousin no one has heard of. Whoever stands next in line has reason to wish the heirs off the moor.",
      },
    ],
    threads: [
      {
        id: "th-hound", title: "Is the hound real?", kind: "mystery", characters: ["the-hound", "charles-baskerville"], notes: "",
        description: "A supernatural curse, or something of flesh and blood that someone is using?",
        opened: "ch-2",
        beats: [
          { id: "th-hound-1", chapter: "ch-2", text: "Mortimer saw huge paw-prints near Sir Charles's body.", quote: "Mr. Holmes, they were the footprints of a gigantic hound!" },
          { id: "th-hound-2", chapter: "ch-7", text: "A long, low moan sweeps the moor; the peasants say it is the hound." },
          { id: "th-hound-3", chapter: "ch-12", text: "The hound runs Selden to his death in Sir Henry's old clothes." },
        ],
        resolved: "ch-14", resolution: "A real hound, half bloodhound and half mastiff, its jaws daubed with phosphorus. Holmes shoots it as it brings Sir Henry down.",
      },
      {
        id: "th-warning", title: "Who sent the warning?", kind: "mystery", characters: ["henry-baskerville", "stapleton-sister"], notes: "",
        description: "Someone in London knew where Sir Henry was staying, and wanted him off the moor.",
        opened: "ch-4",
        beats: [
          { id: "th-warning-1", chapter: "ch-4", text: "A note of words cut from the Times reaches Sir Henry at his hotel.", quote: "As you value your life or your reason keep away from the moor." },
          { id: "th-warning-2", chapter: "ch-7", text: "Miss Stapleton, taking Watson for Sir Henry, begs him to go straight back to London." },
        ],
        resolved: "ch-15", resolution: "Beryl sent it. She dared not write in her own hand, and wanted to save Sir Henry from her husband.",
      },
      {
        id: "th-boots", title: "Sir Henry's missing boots", kind: "mystery", characters: ["henry-baskerville", "stapleton"], notes: "",
        description: "Why would a thief take one boot, and then a different one?",
        opened: "ch-4",
        beats: [
          { id: "th-boots-1", chapter: "ch-4", text: "One of a new pair of brown boots goes missing from the hotel." },
          { id: "th-boots-2", chapter: "ch-5", text: "The brown boot turns up again, and an old black one disappears instead." },
        ],
        resolved: "ch-15", resolution: "Stapleton needed something Sir Henry had worn, to set the hound on his scent. A new boot was no use to him.",
      },
      {
        id: "th-beard", title: "The bearded man in the cab", kind: "mystery", characters: ["bearded-spy", "john-clayton", "barrymore"], notes: "",
        description: "Who is following Sir Henry through London?",
        opened: "ch-4",
        beats: [
          { id: "th-beard-1", chapter: "ch-5", text: "The cabman Clayton says his fare gave his name as Sherlock Holmes." },
          { id: "th-beard-2", chapter: "ch-7", text: "Barrymore wears a black beard, and the test telegram never reached his hand." },
        ],
        resolved: "ch-15", resolution: "Stapleton, in a false beard, followed Sir Henry and his wife through London.",
      },
      {
        id: "th-window", title: "The light in the window", kind: "subplot", characters: ["barrymore", "mrs-barrymore", "selden"], notes: "",
        description: "What is Barrymore doing at the moor window at two in the morning?",
        opened: "ch-8",
        beats: [
          { id: "th-window-1", chapter: "ch-8", text: "Watson sees Barrymore holding a candle to the window, staring out at the moor." },
        ],
        resolved: "ch-9", resolution: "He is signalling to Selden, Mrs. Barrymore's brother, that food is waiting for him.",
      },
      {
        id: "th-tor", title: "The man on the tor", kind: "mystery", characters: ["man-on-tor", "moor-boy", "sherlock-holmes"], notes: "",
        description: "A tall, thin figure on the skyline, and he is not the convict.",
        opened: "ch-9",
        beats: [
          { id: "th-tor-1", chapter: "ch-10", text: "Barrymore says another man is hiding in the old huts, and a boy brings him food." },
          { id: "th-tor-2", chapter: "ch-11", text: "Frankland's telescope finds the boy; Watson finds the hut, and a note of his own movements in it." },
        ],
        resolved: "ch-11", resolution: "It is Holmes, who has lived on the moor in secret all along.",
      },
      {
        id: "th-ll", title: "Who is L. L.?", kind: "mystery", characters: ["laura-lyons", "charles-baskerville", "stapleton"], notes: "",
        description: "A woman asked Sir Charles to be at the gate at ten o'clock, on the night he died.",
        opened: "ch-10",
        beats: [
          { id: "th-ll-1", chapter: "ch-10", text: "Barrymore tells of a burnt letter signed L. L.; Mortimer names Laura Lyons of Coombe Tracey." },
          { id: "th-ll-2", chapter: "ch-11", text: "Laura Lyons admits she wrote it, and swears she never went." },
        ],
        resolved: "ch-13", resolution: "Stapleton dictated the letter and then stopped her going, with a promise to marry her.",
      },
      {
        id: "th-beryl", title: "Sir Henry and Miss Stapleton", kind: "arc", characters: ["henry-baskerville", "stapleton-sister", "stapleton"], notes: "",
        description: "Sir Henry falls for Beryl, and her brother will not have it.",
        opened: "ch-8",
        beats: [
          { id: "th-beryl-1", chapter: "ch-9", text: "Stapleton storms across the moor to break up the proposal, then comes to apologise." },
          { id: "th-beryl-2", chapter: "ch-12", text: "Holmes tells Watson the lady is not Stapleton's sister. She is his wife." },
        ],
        resolved: "ch-15", resolution: "The truth breaks Sir Henry's heart and his nerves. He sails round the world with Mortimer to mend.",
      },
    ],
  },
};

/** several details one sentence of the book states */
function details(character: string, chapter: string, quote: string, pairs: [string, string][]): Fact[] {
  return pairs.map(([label, value], i) => ({ id: `fact-${character}-${chapter}-${i}`, character, chapter, label, value, quote }));
}
