const SALE_SOUND = "/sounds/venda.mp3"

let audio: HTMLAudioElement | null = null
let queued = false
let armed = false

function element() {
  if (!audio) {
    audio = new Audio(SALE_SOUND)
    audio.preload = "auto"
  }
  return audio
}

function playNow() {
  const node = element()
  node.currentTime = 0
  return node.play()
}

function arm() {
  if (armed || typeof window === "undefined") return
  armed = true
  const unlock = () => {
    armed = false
    window.removeEventListener("pointerdown", unlock)
    window.removeEventListener("keydown", unlock)
    if (!queued) return
    queued = false
    void playNow().catch(() => {})
  }
  window.addEventListener("pointerdown", unlock)
  window.addEventListener("keydown", unlock)
}

export function playSaleSound() {
  if (typeof window === "undefined") return
  queued = true
  void playNow()
    .then(() => {
      queued = false
    })
    .catch(() => {
      arm()
    })
}
