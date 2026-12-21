// A small profanity (and bullying) filter for player names. Copied from the
// fire pit's (fp/src/profanity.js: apps share no code) and extended with
// hurtful words: Zigbee Wars is for blowing up rocket-ships, not people.
//
// isProfane(name) catches the usual words, also when spelled with numbers
// or symbols (f4ck, $h1t), spaced out (f u c k), stretched (fuuuck) or
// with accents. Two lists:
//   - ANYWHERE: words found even inside other words ("xXfuckerXx",
//     "killyourself").
//   - ALONE: short words that are only bad on their own, because they hide
//     in innocent names: "ass" (Cassidy), "dick" (Dickens), "cock"
//     (Hancock), "rape" (Grape), "anal" (Canal), "cum" (Cucumber).
// Words are split on spaces, symbols and camelCase ("BigDick" = big dick).
// It's a filter, not a fortress: a determined troll will find a way, and
// then someone tells the owner, who adds a word here (and a name to
// zw/test/profanity.test.mjs: node zw/test/profanity.test.mjs).
//
// Where it's used: the menu refuses such a name (with one of REJECTIONS),
// and shownName() in game.js shows any name that gets through anyway (an
// old cookie or record, the console) as "Redacted node". Not in the
// database rules: those can't undo the spelling tricks, and a name only
// matters where it's shown.

const ANYWHERE = [
  'fuck', 'fuk', 'fck', 'phuck', 'shit', 'cunt', 'bitch', 'bastard', 'whore', 'slut',
  'pussy', 'penis', 'vagina', 'dildo', 'porn', 'jizz', 'wank', 'twat', 'asshole', 'arsehole',
  'motherf', 'bollock', 'piss', 'boob', 'nigger', 'nigga', 'faggot', 'retard', 'tranny',
  'hitler', 'nazi', 'kurva', 'kurwa', 'kurac', 'picka', 'picsa', 'jebem', 'jebo', 'jebi',
  'bazdmeg', 'baszd', 'pizda', 'scheisse', 'ficken', 'puta', 'mierda', 'cazzo', 'merde',
  // Hurtful: telling people to hurt themselves, hate, bullying.
  'killyourself', 'killurself', 'killyoself', 'hangyourself', 'neckyourself', 'kysnow', 'gokys',
  'slitwrist', 'drinkbleach', 'gasthe', 'whitepower', 'siegheil', 'heilhit', 'ethnicclean', 'genocide',
  'subhuman', 'untermensch', 'mongoloid', 'spastic', 'cripple', 'nobodylovesyou', 'everyonehatesyou',
  'youshoulddie', 'uglybitch', 'fatbitch', 'cigan', 'zigeuner', 'cigany', 'negro', 'kanake', 'shiptar', 'siptar'
]
const ALONE = [
  'ass', 'asses', 'arse', 'dick', 'dicks', 'cock', 'cocks', 'cum', 'rape', 'anal', 'tit',
  'tits', 'fag', 'fags', 'prick', 'coon', 'dyke', 'kike', 'spic', 'chink', 'geci', 'jeb',
  'sex', 'butt', 'damnit',
  // Hurtful on their own.
  'kys', 'kms', 'kkk', 'loser', 'losers', 'idiot', 'moron', 'imbecile', 'stupid', 'dumb', 'dumbass', 'ugly',
  'fatso', 'fatty', 'freak', 'spaz', 'retarded', 'lesbo', 'paki', 'gyp', 'gypsy', 'wetback',
  'gook', 'jap', 'nig', 'cuck', 'incel', 'simp', 'dieyou', 'hateyou', 'killme', 'nazis',
  'cigo', 'peder', 'buzi', 'buzik', 'kreten', 'debil', 'idiota', 'glupan', 'hulye'
]
// Innocent words that contain a bad one, removed before looking.
const INNOCENT = ['montenegro', 'scunthorpe', 'penistone', 'shitake', 'shiitake', 'matsushita', 'cockburn', 'hitchcock', 'peacock', 'hancock', 'dickens', 'cassidy', 'pissarro']

const LEET = { 0: 'o', 1: 'i', '!': 'i', '|': 'i', 3: 'e', 4: 'a', '@': 'a', 5: 's', $: 's', 7: 't', '+': 't', 9: 'g' }

// "fuuuck" → "fuck" (letters said three times or more say it once).
const squeeze = (s) => s.replace(/(.)\1{2,}/g, '$1')
// Letters only ("f.u.c.k" → "fuck"); also with doubles squeezed ("fuuck").
const forms = (s) => {
  const flat = s.replace(/[^a-z]/g, '')
  return [flat, squeeze(flat), flat.replace(/(.)\1{2,}/g, '$1$1'), flat.replace(/(.)\1+/g, '$1')]
}

function normalize(name) {
  return String(name ?? '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')           // BigDick → Big Dick
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '') // pička → picka
    .toLowerCase()
    .replace(/[0-9!|@$+]/g, (c) => LEET[c] ?? ' ')
}

export function isProfane(name) {
  let text = normalize(name)
  for (const w of INNOCENT) text = text.replaceAll(w, ' ')
  // Anywhere: in the whole name squashed together ("f u c k", "fuuuck").
  const whole = forms(text)
  if (ANYWHERE.some((w) => whole.some((f) => f.includes(w)))) return true
  // Alone: word by word ("Big Ass", "big_ass", "B1g 4ss").
  const words = text.split(/[^a-z]+/).filter(Boolean)
  // Spelled out letter by letter ("k y s"): runs of single letters are a word too.
  for (const run of text.match(/\b[a-z](?:[^a-z]+[a-z]\b)+/g) || []) words.push(run.replace(/[^a-z]/g, ''))
  return words.some((word) => forms(word).some((f) => ALONE.includes(f) || ANYWHERE.some((w) => f.includes(w))))
}

// What the menu says to a name it refuses (one at random).
export const REJECTIONS = [
  'Packet dropped: that name failed the network\'s checksum of decency.',
  'The coordinator refuses to commission a node by that name. Try one your mother could read off the lobby.',
  'Interference detected on the decency band. Pick another name.',
  'That name was jammed at the PHY layer. Something less rude will get through.',
  'Nice try. The mesh routed that one straight to /dev/null.',
  'Error 0xBAD: be nicer. Blow up their rocket-ship, not their feelings.',
  'Even Zigbee 1.0 had standards. Lower ones, but still. Another name, please.'
]
export const rejection = () => REJECTIONS[Math.floor(Math.random() * REJECTIONS.length)]
