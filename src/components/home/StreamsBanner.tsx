import React from 'react';
import { ArrowUpRight } from 'lucide-react';
import { OFF_AIR } from '../../lib/streamStatus';
import type { OnAir } from '../../lib/streamStatus';
import { useStreamStatus } from './useStreamStatus';

/**
 * Where the channel streams. To point a button somewhere else, change its line.
 * Twitch: the address the old stream banner used. YouTube: the channel, exactly as the owner gave it (2026-12-04);
 * the walkthrough banner right above this one already links the playlist.
 */
const TWITCH_URL = 'https://www.twitch.tv/vicecityhub';
const YOUTUBE_URL = 'https://www.youtube.com/@VICECITY_HUB';

/**
 * The two brand glyphs, drawn inline (24x24 paths from the Simple Icons set; the marks belong to Twitch and YouTube).
 * Nothing is requested from either site until the visitor clicks, and there is no image file to load or to go missing.
 */
function TwitchGlyph() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" className="h-full w-full fill-current">
      <path d="M11.571 4.714h1.715v5.143H11.57zm4.715 0H18v5.143h-1.714zM6 0L1.714 4.286v15.428h5.143V24l4.286-4.286h3.428L22.286 12V0zm14.571 11.143l-3.428 3.428h-3.429l-3 3v-3H6.857V1.714h13.714Z" />
    </svg>
  );
}

function YouTubeGlyph() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" className="h-full w-full fill-current">
      <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
    </svg>
  );
}

/**
 * The red "LIVE" tag. Shown only when the stream-status function confirmed the broadcast a moment ago (src/lib/streamStatus.ts).
 * Decorative for screen readers: the link itself says "live now" (see `hint`). The dot pulses only for people who have not asked for less motion.
 * The dot is a pseudo-element, so the tag is one flat element and the markup stays simple to read out and to test.
 */
function LiveChip() {
  return (
    <span
      aria-hidden="true"
      className="inline-flex flex-none items-center gap-1 rounded-sm bg-[#e11d2e] px-1.5 py-[3px] font-orbitron text-micro font-extrabold uppercase leading-none tracking-widest text-white shadow-[0_0_12px_rgba(255,40,60,0.75)] before:block before:h-1.5 before:w-1.5 before:rounded-full before:bg-white before:content-[''] motion-safe:before:animate-pulse"
    >
      Live
    </span>
  );
}

interface PlatformLinkProps {
  href: string;
  /** Platform name, small, above the call to action. Hidden from screen readers: the call to action already names it. */
  label: string;
  cta: string;
  note: string;
  /** Read out after the call to action (screen readers only). */
  hint: string;
  /** Is this platform on air right now? Only ever true when the stream-status function confirmed it. */
  live?: boolean;
  /** Classes for this platform's colors, written out in full so the Tailwind compiler can see every one of them. */
  tone: { hover: string; glyph: string; label: string };
  /** Extra classes for the box (the divider between the two halves). */
  extra?: string;
  children: React.ReactNode;
}

/** One half of the banner. The whole half is the link; the neon of its own platform lights up on hover and on keyboard focus. */
function PlatformLink({ href, label, cta, note, hint, live = false, tone, extra = '', children }: PlatformLinkProps) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={`group relative flex items-center gap-4 px-5 py-4 transition-[background-color,box-shadow] duration-300 motion-reduce:transition-none sm:gap-5 sm:px-7 sm:py-5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-neonCyan ${tone.hover} ${extra}`}
    >
      <span
        aria-hidden="true"
        className={`flex h-11 w-11 flex-none items-center justify-center transition duration-300 group-hover:scale-110 group-focus-visible:scale-110 motion-reduce:transition-none motion-reduce:group-hover:scale-100 motion-reduce:group-focus-visible:scale-100 sm:h-14 sm:w-14 ${tone.glyph}`}
      >
        {children}
      </span>
      <span className="min-w-0 flex-1">
        {/* The row is as tall as the tag in both states, so the tag appearing (after the page has loaded) moves nothing. */}
        <span className="flex min-h-[15px] items-center gap-2">
          <span aria-hidden="true" className={`block font-orbitron text-micro font-bold uppercase tracking-[0.25em] ${tone.label}`}>
            {label}
          </span>
          {live && <LiveChip />}
        </span>
        <span className="mt-0.5 block font-orbitron text-[0.9375rem] font-extrabold uppercase leading-tight tracking-wide text-white sm:text-base">
          {cta}
        </span>
        <span className="mt-1 block text-xs leading-snug text-white/55">{note}</span>
      </span>
      <ArrowUpRight
        size={20}
        aria-hidden="true"
        className="flex-none text-white/40 transition duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-white motion-reduce:transition-none motion-reduce:group-hover:transform-none"
      />
      <span className="sr-only">{hint}</span>
    </a>
  );
}

/**
 * Streams banner for the home page hero: one banner split in two, Twitch on the left and YouTube on the right (stacked on phones),
 * so the visitor picks the platform they like. Rendered under the walkthrough banner, above the call-to-action buttons.
 *
 * LIVE tags (added 2026-12-06): a static page cannot know whether the channel is on air, so the home page asks the `stream-status` edge
 * function (our own server, which holds the Twitch and YouTube keys) and shows a red tag on a half only while that platform is confirmed live.
 * Without a confirmation there is no tag, and the banner is exactly what it was.
 * No iframe, no thumbnail, no image file: both logos are inline SVG and nothing from Twitch or YouTube loads until the click.
 */
export function StreamsBanner() {
  const onAir = useStreamStatus();
  return <StreamsBannerView onAir={onAir} />;
}

/** The banner itself; `onAir` says which halves wear the LIVE tag. Split from the hook so it can be looked at, and tested, in either state. */
export function StreamsBannerView({ onAir = OFF_AIR }: { onAir?: OnAir }) {
  return (
    <section aria-label="Vice City Hub streams: Twitch or YouTube" className="relative z-10 mt-4 w-full max-w-[1280px] text-left lg:mt-5">
      {/* A one-pixel border that runs from Twitch purple to YouTube red; the dark glass inside takes a faint tint of both. */}
      <div className="rounded-xl bg-gradient-to-r from-[#9146FF]/70 via-neonPink/50 to-[#FF0000]/70 p-px shadow-[0_0_40px_rgba(255,0,255,0.15)]">
        <div className="overflow-hidden rounded-[11px] bg-black/85 backdrop-blur-md">
          <div className="flex flex-col gap-1 border-b border-white/10 px-5 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6 sm:px-7">
            <div>
              <p className="font-orbitron text-micro font-bold uppercase tracking-[0.25em] text-neonPink">The Streams</p>
              <h2 className="font-orbitron text-sm font-extrabold uppercase leading-tight text-white sm:text-base">
                GTA VI Streams: <span className="text-neonCyan">Pick Your Platform</span>
              </h2>
            </div>
            <p className="text-mini leading-snug text-white/45 sm:max-w-sm sm:text-right">
              Same host, same crashes, two different chats. Both free. Neither sells Shark Cards.
            </p>
          </div>

          {/* `auto-rows-fr`: when the halves stack on a phone they get the same height, so the "or" chip sits exactly on the seam. */}
          <div className="relative grid auto-rows-fr grid-cols-1 md:grid-cols-2">
            <PlatformLink
              href={TWITCH_URL}
              label="Twitch"
              cta="Watch on Twitch"
              note="Live chat, hot takes, zero filter."
              hint={onAir.twitch ? ' (live now, opens Twitch in a new tab)' : ' (opens Twitch in a new tab)'}
              live={onAir.twitch}
              tone={{
                hover: 'hover:bg-[#9146FF]/10 hover:shadow-[inset_0_0_60px_rgba(145,70,255,0.25)] focus-visible:bg-[#9146FF]/10',
                glyph: 'text-[#9146FF] drop-shadow-[0_0_6px_rgba(145,70,255,0.55)] group-hover:drop-shadow-[0_0_12px_rgba(145,70,255,1)] group-focus-visible:drop-shadow-[0_0_12px_rgba(145,70,255,1)]',
                label: 'text-[#b794ff]',
              }}
            >
              <TwitchGlyph />
            </PlatformLink>
            <PlatformLink
              href={YOUTUBE_URL}
              label="YouTube"
              cta="Watch on YouTube"
              note="Streams, uploads and the occasional rage-quit."
              hint={onAir.youtube ? ' (live now, opens YouTube in a new tab)' : ' (opens YouTube in a new tab)'}
              live={onAir.youtube}
              extra="border-t border-white/10 md:border-l md:border-t-0"
              tone={{
                hover: 'hover:bg-[#FF0000]/10 hover:shadow-[inset_0_0_60px_rgba(255,0,0,0.22)] focus-visible:bg-[#FF0000]/10',
                glyph: 'text-[#FF0000] drop-shadow-[0_0_6px_rgba(255,0,0,0.5)] group-hover:drop-shadow-[0_0_12px_rgba(255,0,0,0.95)] group-focus-visible:drop-shadow-[0_0_12px_rgba(255,0,0,0.95)]',
                label: 'text-[#ff6b6b]',
              }}
            >
              <YouTubeGlyph />
            </PlatformLink>

            <span
              aria-hidden="true"
              className="pointer-events-none absolute left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/20 bg-black px-2.5 py-1 font-orbitron text-micro font-bold uppercase tracking-widest text-white/70 shadow-[0_0_16px_rgba(255,0,255,0.35)]"
            >
              or
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
