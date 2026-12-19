// The man's chosen name, kept in a cookie for a year (Path=/fp/).
const COOKIE = 'fpName'

export function loadName() {
  const m = document.cookie.match(new RegExp(`(?:^|; )${COOKIE}=([^;]*)`))
  try {
    return m ? decodeURIComponent(m[1]) : ''
  } catch {
    return ''
  }
}

export function saveName(name) {
  const secure = location.protocol === 'https:' ? '; Secure' : ''
  document.cookie = name
    ? `${COOKIE}=${encodeURIComponent(name)}; Path=/fp/; Max-Age=${365 * 86400}; SameSite=Lax${secure}`
    : `${COOKIE}=; Path=/fp/; Max-Age=0; SameSite=Lax${secure}`
}
