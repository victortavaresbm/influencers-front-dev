// A short two-note chime made in the browser: no audio file to load.
let context: AudioContext | null = null

// Browsers only allow sound after the person interacts with the page.
export function unlockChime() {
  context ??= new AudioContext()
  if (context.state === "suspended") void context.resume()
}

// Tabs of the same browser share the last notice that rang: one sound, not one per tab.
const LAST_KEY = "notices-last-chime"

export function playChime(noticeId: string) {
  if (!context || context.state !== "running") return
  if (window.localStorage.getItem(LAST_KEY) === noticeId) return
  window.localStorage.setItem(LAST_KEY, noticeId)
  for (const [index, frequency] of [880, 1174.66].entries()) {
    const start = context.currentTime + index * 0.16
    const tone = context.createOscillator()
    const volume = context.createGain()
    tone.frequency.value = frequency
    volume.gain.setValueAtTime(0.0001, start)
    volume.gain.exponentialRampToValueAtTime(0.25, start + 0.02)
    volume.gain.exponentialRampToValueAtTime(0.0001, start + 0.45)
    tone.connect(volume).connect(context.destination)
    tone.start(start)
    tone.stop(start + 0.5)
  }
}
