// The player's chosen name, kept in a cookie for a year. An empty cookie
// means "no name chosen": the game then assigns "Player N" for the visit.
const COOKIE = 'swPlayerName'

export function loadPlayerName() {
  const m = document.cookie.match(new RegExp(`(?:^|; )${COOKIE}=([^;]*)`))
  try {
    return m ? decodeURIComponent(m[1]) : ''
  } catch {
    return ''
  }
}

export function savePlayerName(name, path) {
  const secure = location.protocol === 'https:' ? '; Secure' : ''
  document.cookie = name
    ? `${COOKIE}=${encodeURIComponent(name)}; Path=${path}; Max-Age=${365 * 86400}; SameSite=Lax${secure}`
    : `${COOKIE}=; Path=${path}; Max-Age=0; SameSite=Lax${secure}`
}
