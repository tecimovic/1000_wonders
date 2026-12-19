// What's in the booze stack. A drink record stores the index (d) of what he
// grabbed, so everyone sees the same thing and the same happy line; the
// rules import the list's length. Add lines freely (at the end, so old
// records keep meaning the same drink).
//   kind: what's drawn in his hand ('can', 'bottle' or 'shot')
export const DRINKS = [
  { kind: 'can', say: 'Nice beer!' },
  { kind: 'bottle', say: 'Yummy balkan rakija!' },
  { kind: 'can', say: 'Warm. Perfect.' },
  { kind: 'bottle', say: "Grandpa's rakija. 60%." },
  { kind: 'shot', say: 'Pálinka! Egészségedre!' },
  { kind: 'can', say: "It's light beer. Don't judge." },
  { kind: 'bottle', say: 'Šljivovica! Živeli!' },
  { kind: 'can', say: 'Who brought radler?!' },
  { kind: 'bottle', say: 'Ahh. Cheap whiskey.' },
  { kind: 'shot', say: 'Jägermeister. Why.' },
  { kind: 'can', say: 'Is this mine? It is now.' },
  { kind: 'bottle', say: 'Homemade wine. Brave.' }
]
