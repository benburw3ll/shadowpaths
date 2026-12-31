// Starts the service worker in a built app. In development there is none, so a change always shows.
export function registerServiceWorker(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  window.addEventListener('load', () => {
    // A failure (no signal, an ended sign-in) leaves the last worker in place, and the next open tries again.
    navigator.serviceWorker.register('/sw.js').catch(() => undefined)
  })
}
