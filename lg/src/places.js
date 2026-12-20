// The places on the map, live from the lg-world Firebase project (see
// lg/doc/firebase-setup.md), or from lg/places.json while that isn't set up.
// lg/places.json is the backup of the database: `./p lg download` writes the
// database into it (toFile), `./p lg upload` writes it into the database
// (uploadUpdates). Posted places keep their id, who, by and at in it.
//
// Data layout (Realtime Database):
//   places/<dimension>/<id>  a place: { name, x, y, z, type, features?,
//                            who?, by?, at? }. <dimension> is overworld,
//                            nether or end. <id> is "s-<slug of the name>"
//                            for places entered in lg/places.json, a push
//                            id for places posted from the game (the Map
//                            Marker mod, lg/mod/), which also carry by
//                            (uid), who (player name) and at (server time).
//   meta/types/<type>        true: the place types (the mod's choices; the
//                            rules only accept these). Written by deploy.
//   allow/<uid>              { name, at }: who may post (`./p lg allow`).
//   last/<uid>               the server time of that uid's last post (the
//                            rules make it a cooldown).
// The limits below are checked by the rules and by the mod (MarkScreen.java).

export const DIMENSIONS = ['overworld', 'nether', 'end']
export const NAME_MAX = 60
export const FEATURES_MAX = 8
export const FEATURE_MAX = 32
export const WHO_MAX = 16
export const TYPE_MAX = 40
export const COORD_MAX = 30_000_000
export const Y_MIN = -64
export const Y_MAX = 320
export const POST_COOLDOWN_MS = 5000
// Types offered in the game besides the ones lg/places.json already uses.
export const EXTRA_TYPES = ['base', 'farm', 'mine', 'other']

const isInt = (v) => Number.isInteger(v)

// The database's places → { overworld: [...], nether: [...], end: [...] },
// each sorted by name, malformed entries skipped. Features come back from the
// database as arrays (or objects with keys 0..n, if sparse).
export function toLists(data) {
  const out = {}
  for (const dim of DIMENSIONS) {
    const list = []
    for (const p of Object.values(data?.[dim] ?? {})) {
      if (!p || typeof p.name !== 'string' || !isInt(p.x) || !isInt(p.y) || !isInt(p.z)) continue
      const features = Object.values(p.features ?? {}).filter((f) => typeof f === 'string')
      list.push({
        name: p.name, x: p.x, y: p.y, z: p.z,
        type: typeof p.type === 'string' ? p.type : null,
        features,
        ...(typeof p.who === 'string' ? { who: p.who } : {})
      })
    }
    list.sort((a, b) => a.name.localeCompare(b.name))
    out[dim] = list
  }
  return out
}

// A place's id when places.json doesn't give one: "s-" + its name in
// lowercase letters, digits and dashes (a repeated one gets -2, -3, ...).
export function slug(name) {
  return name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'place'
}

const KEY_BAD = /[.#$[\]/]/

// places.json → { <dim>: { <id>: place as stored } }, checking every entry
// (throws an Error listing all problems). An entry's id is its "id" field
// (places posted from the game keep theirs), else s-<slug of its name>.
export function fromFile(file) {
  const out = {}
  const problems = []
  for (const dim of Object.keys(file ?? {})) {
    if (!DIMENSIONS.includes(dim)) problems.push(`unknown dimension "${dim}"`)
  }
  for (const dim of DIMENSIONS) {
    const used = new Set()
    out[dim] = {}
    for (const [i, p] of (file?.[dim] ?? []).entries()) {
      const where = `${dim}[${i}]${p && typeof p.name === 'string' ? ` "${p.name}"` : ''}`
      const bad = (why) => problems.push(`${where}: ${why}`)
      if (!p || typeof p !== 'object') { bad('not an object'); continue }
      if (typeof p.name !== 'string' || !p.name.trim() || p.name.length > NAME_MAX) bad(`name must be 1-${NAME_MAX} characters`)
      for (const k of ['x', 'y', 'z']) if (!isInt(p[k])) bad(`${k} must be a whole number`)
      if (typeof p.type !== 'string' || !p.type || p.type.length > TYPE_MAX || KEY_BAD.test(p.type)) bad('type must be a short text without . # $ [ ] /')
      if (p.features !== undefined && (!Array.isArray(p.features) || p.features.some((f) => typeof f !== 'string' || !f))) bad('features must be a list of texts')
      for (const k of ['who', 'by']) if (p[k] !== undefined && typeof p[k] !== 'string') bad(`${k} must be a text`)
      if (p.at !== undefined && !isInt(p.at)) bad('at must be a time (ms)')
      if (p.id !== undefined && (typeof p.id !== 'string' || !p.id || KEY_BAD.test(p.id))) bad('id must be a text without . # $ [ ] /')
      const extra = Object.keys(p).filter((k) => !['name', 'x', 'y', 'z', 'type', 'features', 'who', 'by', 'at', 'id'].includes(k))
      if (extra.length) bad(`unknown field(s): ${extra.join(', ')}`)
      let id = p.id
      if (id === undefined && typeof p.name === 'string') {
        id = 's-' + slug(p.name)
        for (let n = 2; used.has(id); n++) id = `s-${slug(p.name)}-${n}`
      }
      if (used.has(id)) bad(`id "${id}" is used twice`)
      used.add(id)
      out[dim][id] = {
        name: p.name, x: p.x, y: p.y, z: p.z, type: p.type,
        ...(p.features?.length ? { features: p.features } : {}),
        ...(p.who !== undefined ? { who: p.who } : {}),
        ...(p.by !== undefined ? { by: p.by } : {}),
        ...(p.at !== undefined ? { at: p.at } : {})
      }
    }
  }
  if (problems.length) throw new Error('lg/places.json has problems:\n  ' + problems.join('\n  '))
  return out
}

// The database's places → places.json, in the order of the old file (places
// it already had stay where they were), new ones at the end of their
// dimension (oldest first). Ids are kept for places that don't have the
// s-<slug> kind (the ones posted from the game).
export function toFile(data, oldFile = {}) {
  const old = (() => {
    try {
      return fromFile(oldFile)
    } catch {
      return {}
    }
  })()
  const out = {}
  // Dimensions in the old file's order too.
  const dims = [...Object.keys(oldFile ?? {}).filter((d) => DIMENSIONS.includes(d)), ...DIMENSIONS]
  for (const dim of new Set(dims)) {
    const entries = Object.entries(data?.[dim] ?? {}).filter(([, p]) => p && typeof p.name === 'string')
    const rank = new Map(Object.keys(old[dim] ?? {}).map((id, i) => [id, i]))
    entries.sort(([a, pa], [b, pb]) => {
      const ra = rank.get(a) ?? Infinity
      const rb = rank.get(b) ?? Infinity
      if (ra !== rb) return ra - rb
      return (pa.at ?? 0) - (pb.at ?? 0) || pa.name.localeCompare(pb.name)
    })
    out[dim] = entries.map(([id, p]) => ({
      name: p.name, x: p.x, y: p.y, z: p.z, type: p.type,
      features: Object.values(p.features ?? {}),
      ...(p.who !== undefined ? { who: p.who } : {}),
      ...(p.by !== undefined ? { by: p.by } : {}),
      ...(p.at !== undefined ? { at: p.at } : {}),
      ...(id.startsWith('s-') ? {} : { id })
    }))
  }
  return out
}

// places.json's text: 4-space indent, one field per line, features on one line.
export function formatFile(file) {
  const dims = Object.keys(file).map((dim) => {
    const places = file[dim].map((p) => '        {\n' + Object.entries(p)
      .map(([k, v]) => `            ${JSON.stringify(k)}: ${Array.isArray(v) ? `[${v.map((f) => JSON.stringify(f)).join(', ')}]` : JSON.stringify(v)}`)
      .join(',\n') + '\n        }')
    return `    ${JSON.stringify(dim)}: [${places.length ? '\n' + places.join(',\n') + '\n    ' : ''}]`
  })
  return '{\n' + dims.join(',\n') + '\n}\n'
}

// The update that puts places.json "on top of" the database: every place in
// the file written as it is there (replacing what the database has under its
// id), s- places that are no longer in the file removed, and its types added
// to meta/types (with EXTRA_TYPES; types are never removed here). Places in
// the database with other ids that the file doesn't have (posted from the
// game since the last download) are kept, and listed in `kept`.
export function uploadUpdates(file, current) {
  const places = fromFile(file)
  const updates = {}
  const kept = []
  const removed = []
  const types = new Set(EXTRA_TYPES)
  let written = 0
  for (const dim of DIMENSIONS) {
    for (const [id, p] of Object.entries(places[dim])) {
      updates[`places/${dim}/${id}`] = p
      types.add(p.type)
      written++
    }
    for (const id of Object.keys(current?.[dim] ?? {})) {
      if (id in places[dim]) continue
      if (id.startsWith('s-')) {
        updates[`places/${dim}/${id}`] = null
        removed.push(`${dim}/${id}`)
      } else {
        kept.push(`${dim}/${id}`)
      }
    }
  }
  for (const t of types) updates[`meta/types/${t}`] = true
  return { updates, written, removed, kept, types: [...types].sort() }
}
