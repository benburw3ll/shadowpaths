// Who is asking: every outside call about places names the app and its version (docs/adr/0004,
// decision 7). A contact is added only when the owner has set one in settings, never here.
const APP = 'Shadowpaths/1.0'

export function userAgent(contact: string): string {
  // A header holds plain characters only, on one line.
  const plain = contact.replace(/[^\x20-\x7e]/g, '').replace(/[()]/g, '').trim()
  return plain === '' ? `${APP} (a personal app)` : `${APP} (a personal app; ${plain})`
}
