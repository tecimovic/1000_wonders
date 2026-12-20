// A small profanity filter for the men's names. Greg runs a family backyard.
//
// isProfane(name) catches the usual words, also when spelled with numbers
// or symbols (f4ck, $h1t), spaced out (f u c k), stretched (fuuuck) or
// with accents. Two lists:
//   - ANYWHERE: words found even inside other words ("xXfuckerXx").
//   - ALONE: short words that are only bad on their own, because they hide
//     in innocent names: "ass" (Cassidy), "dick" (Dickens), "cock"
//     (Hancock), "rape" (Grape), "anal" (Canal), "cum" (Cucumber).
// Words are split on spaces, symbols and camelCase ("BigDick" = big dick).
// It's a filter, not a fortress: a determined man will find a way, and then
// someone tells the owner, who adds a word here.
//
// Where it's used: the join card refuses such a name, and watchMen in pit.js
// shows any man whose name gets through (an old record, the console) under
// his face's name instead. Not in the database rules: those can't undo the
// spelling tricks, and the name only matters where it's shown.

const ANYWHERE = [
  'fuck', 'fuk', 'fck', 'phuck', 'shit', 'cunt', 'bitch', 'bastard', 'whore', 'slut',
  'pussy', 'penis', 'vagina', 'dildo', 'porn', 'jizz', 'wank', 'twat', 'asshole', 'arsehole',
  'motherf', 'bollock', 'piss', 'boob', 'nigger', 'nigga', 'faggot', 'retard', 'tranny',
  'hitler', 'nazi', 'kurva', 'kurwa', 'kurac', 'picka', 'picsa', 'jebem', 'jebo', 'jebi',
  'bazdmeg', 'baszd', 'pizda', 'scheisse', 'ficken', 'puta', 'mierda', 'cazzo', 'merde'
]
const ALONE = [
  'ass', 'asses', 'arse', 'dick', 'dicks', 'cock', 'cocks', 'cum', 'rape', 'anal', 'tit',
  'tits', 'fag', 'fags', 'prick', 'coon', 'dyke', 'kike', 'spic', 'chink', 'geci', 'jeb',
  'sex', 'butt', 'damnit'
]
// Innocent words that contain a bad one, removed before looking.
const INNOCENT = ['scunthorpe', 'penistone', 'shitake', 'shiitake', 'matsushita', 'cockburn', 'hitchcock', 'peacock', 'hancock', 'dickens', 'cassidy', 'pissarro']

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
  return words.some((word) => forms(word).some((f) => ALONE.includes(f) || ANYWHERE.some((w) => f.includes(w))))
}
