export function videoId(input) {
  const text = String(input || '').trim()
  const valid = id => /^[\w-]{11}$/.test(id || '') ? id : ''
  if (valid(text)) return text
  try {
    const url = new URL(/^https?:\/\//i.test(text) ? text : 'https://' + text)
    const host = url.hostname.replace(/^(www|m|music|studio)\./, '')
    const [kind, id] = url.pathname.split('/').filter(Boolean)
    if (host === 'youtu.be') return valid(kind)
    if (host !== 'youtube.com' && host !== 'youtube-nocookie.com') return ''
    if (kind === 'watch' || kind === 'live_chat') return valid(url.searchParams.get('v'))
    return ['live','embed','shorts','video'].includes(kind) ? valid(id) : ''
  } catch { return '' }
}
