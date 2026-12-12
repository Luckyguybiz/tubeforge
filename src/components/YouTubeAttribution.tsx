/**
 * YouTubeAttribution — III.F.2 compliance helper.
 *
 * Display next to any UI that shows data retrieved from the YouTube Data
 * API or YouTube Analytics API (channel stats, video metadata, etc.) so
 * the viewer can see that YouTube is the source.
 *
 * Per YouTube API Services Developer Policies III.F.2.1:
 * "Any API Client page or feature that displays YouTube content...
 *  must make clear to the viewer that YouTube is the source by
 *  displaying YouTube Brand Features in accordance with the
 *  requirements...and the YouTube Branding Guidelines."
 *
 * The Branding Guidelines also ask that the YouTube logo links back to
 * YouTube: the mark opens the channel on YouTube when the channel is
 * known, youtube.com otherwise.
 *
 * Do NOT use this on surfaces that show metrics TubeForge computes from
 * its own records — attributing our own numbers to YouTube would imply
 * they are YouTube data, which III.E.4.h prohibits.
 *
 * The mark itself is rendered by <YouTubeMark>, which enforces the
 * official colours and the 20dp minimum height.
 */
import { YouTubeMark } from "@/components/YouTubeMark";

const CHANNEL_ID = /^UC[\w-]{22}$/;

export function YouTubeAttribution({ label = "Data from YouTube", channelId }: { label?: string; channelId?: string | null }) {
  const href = channelId && CHANNEL_ID.test(channelId)
    ? `https://www.youtube.com/channel/${channelId}`
    : "https://www.youtube.com/";
  return (
    <div
      role="note"
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 8,
        fontSize: 12,
        color: "rgba(255,255,255,0.55)",
        lineHeight: 1,
      }}
    >
      <a href={href} target="_blank" rel="noopener noreferrer" aria-label="YouTube" style={{ display: "inline-flex", lineHeight: 0 }}>
        <YouTubeMark height={24} />
      </a>
      <span>{label}</span>
    </div>
  );
}
