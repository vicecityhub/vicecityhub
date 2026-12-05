import React from 'react';

/**
 * The listing of this MCP server on mcprush.com, a third-party directory that grades MCP servers.
 *
 * The two addresses and the alt text are the badge code mcprush gave the owner (2026-12-02), unchanged.
 * The card is drawn and kept up to date by mcprush, so the visitor's browser has to ask that site for it. To keep that as small
 * as it can be: the request waits until the card is near the screen (`loading="lazy"`), it sends no referrer, and the size is
 * written into the image so the page does not jump when the card arrives. The caption says out loud where the card comes from.
 */
const LISTING_URL = 'https://mcprush.com/to/vice-city-hub-mcp?ref=badge';
const BADGE_URL = 'https://mcprush.com/badge/vice-city-hub-mcp/card.svg';

export function McpDirectoryBadge() {
  return (
    <div className="mt-6 flex flex-col gap-4 border-t border-white/10 pt-6 sm:flex-row sm:items-center sm:gap-6">
      <a
        href={LISTING_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="block w-full max-w-[380px] flex-none rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-neonCyan"
      >
        <img
          src={BADGE_URL}
          alt="Vice City Hub MCP server"
          width={380}
          height={200}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          className="h-auto w-full rounded-lg"
        />
      </a>
      <p className="text-xs leading-relaxed text-gray-400">
        <span className="font-bold uppercase tracking-widest text-neonPink">Report card</span>
        <br />
        Yes, MCP servers get graded now. This one is listed on mcprush.com. The card is theirs: it loads live from their site, shortly before you scroll down to it.
      </p>
    </div>
  );
}
