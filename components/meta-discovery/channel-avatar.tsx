import Image from "next/image"
import { SiYoutube } from "react-icons/si"

// The search sends no picture for a channel (pictureUrl is empty), so an
// empty URL shows the YouTube mark instead of a broken image.
export function ChannelAvatar({ url, size = 48 }: { url?: string; size?: number }) {
  const cls = "shrink-0 rounded-full bg-zinc-200"
  if (!url) {
    return (
      <span className={`${cls} flex items-center justify-center text-zinc-500`} style={{ width: size, height: size }} aria-hidden>
        <SiYoutube size={size / 2} />
      </span>
    )
  }
  return <Image src={url} alt="" width={size} height={size} className={`${cls} object-cover`} />
}
