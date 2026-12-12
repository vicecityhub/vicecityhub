import React, { useEffect, useRef, useState } from 'react';
import nav from '../lib/nav.json';

type Item = { href: string; label: string; key: string; badge?: string };
type Group = { key: string; label: string; items: Item[] };

const groups = nav.groups as Group[];
const bottom = nav.bottom as { href: string; label: string; group: string }[];

const groupActive = (g: Group, page: string) => g.items.some((i) => i.key === page);
const activeGroupKey = (page: string) => groups.find((g) => groupActive(g, page))?.key ?? '';

const Badge = ({ text }: { text: string }) => (
  <span className="text-micro px-1.5 py-0.5 rounded border border-neonPink/60 bg-neonPink/10 text-neonPink font-orbitron font-black mr-1.5">{text}</span>
);

/** A menu opened by the pointer closes this long after the pointer leaves it, which bridges the gap between two groups. */
const CLOSE_DELAY_MS = 140;

/**
 * One-row desktop menu: five groups with dropdowns. ONE state says which dropdown is open and hover, click and keyboard focus
 * all write to it, so two dropdowns can never be open together (they used to stack: a click-opened menu stayed up while
 * hover or focus opened its neighbour). The visibility is state only, no CSS `group-hover` or `focus-within`.
 *  - mouse: hover opens a group and closes the others; moving the pointer away ALWAYS closes it again, also after a click
 *    (a click used to pin the menu open, which was wrong); a click on the button only opens, it never closes;
 *  - touch and pen have no hover, so a tap toggles the menu; a tap outside or on another group closes it;
 *  - keyboard: Tab onto a group opens it, Tab out closes it, Enter keeps it open; Esc closes and keeps the focus on the button.
 */
export function DesktopNav({ activePage }: { activePage: string }) {
  const [open, setOpen] = useState<string | null>(null);
  const openRef = useRef<string | null>(null);
  openRef.current = open;
  /** pointerType of the press that is about to produce a click; '' = no press, i.e. the keyboard (Enter or Space). */
  const press = useRef('');
  const root = useRef<HTMLDivElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const skipFocusOpen = useRef(false);
  const cancelClose = () => window.clearTimeout(timer.current);

  useEffect(() => {
    const outside = (e: MouseEvent) => {
      if (!(e.target as HTMLElement)?.closest?.('[data-navgroup]')) setOpen(null);
    };
    const escape = (e: KeyboardEvent) => {
      const current = openRef.current;
      if (e.key !== 'Escape' || !current) return;
      setOpen(null);
      // Focus inside the panel (on a link): hand it back to the group's button, without that focus re-opening the menu.
      const group = root.current?.querySelector<HTMLElement>(`[data-navgroup="${current}"]`);
      const button = group?.querySelector<HTMLButtonElement>('button');
      if (button && group?.contains(document.activeElement) && document.activeElement !== button) {
        skipFocusOpen.current = true;
        button.focus();
        skipFocusOpen.current = false;
      }
    };
    document.addEventListener('click', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('click', outside);
      document.removeEventListener('keydown', escape);
      window.clearTimeout(timer.current);
    };
  }, []);

  return (
    <div ref={root} className="hidden lg:flex flex-1 items-center justify-center gap-9 font-bold tracking-widest text-xs uppercase">
      {groups.map((g) => {
        const active = groupActive(g, activePage);
        const tone = active ? 'text-neonCyan neon-text-cyan' : 'text-gray-400';
        if (g.items.length === 1) {
          const it = g.items[0];
          return (
            <a key={g.key} href={`./${it.href}`} className={`py-2 hover:text-neonCyan transition-all ${tone}`} aria-current={active ? 'page' : undefined}>
              {g.label}
            </a>
          );
        }
        const isOpen = open === g.key;
        const panelId = `navmenu-${g.key}`;
        return (
          <div
            key={g.key}
            data-navgroup={g.key}
            className="relative"
            onPointerEnter={(e) => {
              if (e.pointerType !== 'mouse') return;
              cancelClose();
              setOpen(g.key);
            }}
            onPointerLeave={(e) => {
              if (e.pointerType !== 'mouse') return;
              cancelClose();
              timer.current = window.setTimeout(() => setOpen((k) => (k === g.key ? null : k)), CLOSE_DELAY_MS);
            }}
            onFocus={(e) => {
              // Keyboard focus only: a mouse click also focuses the button, and that must not open it before the click does.
              if (skipFocusOpen.current || !(e.target as HTMLElement).matches(':focus-visible')) return;
              cancelClose();
              setOpen(g.key);
            }}
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOpen((k) => (k === g.key ? null : k));
            }}
          >
            <button
              type="button"
              aria-haspopup="true"
              aria-expanded={isOpen}
              aria-controls={panelId}
              onPointerDown={(e) => {
                press.current = e.pointerType;
              }}
              onClick={() => {
                // A tap has no hover, so it toggles. A mouse click or Enter only opens: the menu is usually open already
                // (hover or focus did it) and closing it under the cursor would flicker; the pointer leaving closes it.
                const tap = press.current === 'touch' || press.current === 'pen';
                press.current = '';
                cancelClose();
                setOpen((k) => (tap && k === g.key ? null : g.key));
              }}
              className={`py-2 uppercase tracking-widest font-bold hover:text-neonCyan transition-all ${tone}`}
            >
              {g.label} <span aria-hidden className="text-micro opacity-70">▾</span>
            </button>
            <div id={panelId} className={`absolute left-1/2 -translate-x-1/2 top-full pt-3 z-[700] ${isOpen ? 'block' : 'hidden'}`}>
              <div className="glass-card min-w-[210px] py-2 border border-neonPink/25 shadow-2xl flex flex-col">
                {g.items.map((it) => (
                  <a
                    key={it.key}
                    href={`./${it.href}`}
                    aria-current={it.key === activePage ? 'page' : undefined}
                    className={`px-5 py-2.5 flex items-center whitespace-nowrap hover:bg-white/5 hover:text-neonCyan transition-all ${it.key === activePage ? 'text-neonCyan neon-text-cyan' : 'text-gray-300'}`}
                  >
                    {it.badge && <Badge text={it.badge} />}
                    {it.label}
                  </a>
                ))}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Phone hamburger content: the same groups, as headed lists. */
export function MobileNavList({ activePage, onNavigate }: { activePage: string; onNavigate: () => void }) {
  return (
    <div className="w-full max-w-[420px] px-8 grid grid-cols-2 gap-x-6 gap-y-7 text-left">
      {groups.map((g) => (
        <div key={g.key} className={g.items.length === 1 ? 'col-span-1' : ''}>
          <div className="font-orbitron text-micro tracking-[0.25em] text-neonPink mb-2">{g.label}</div>
          <div className="flex flex-col gap-2.5">
            {g.items.map((it) => (
              <a
                key={it.key}
                href={`./${it.href}`}
                onClick={onNavigate}
                className={`flex items-center hover:text-neonCyan transition-all ${it.key === activePage ? 'text-neonCyan neon-text-cyan' : 'text-gray-300'}`}
              >
                {it.badge && <Badge text={it.badge} />}
                {it.label}
              </a>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/** Fixed bottom tab bar, phones and small tablets only. */
export function BottomTabs({ activePage }: { activePage: string }) {
  const current = activeGroupKey(activePage);
  return (
    <nav
      aria-label="Quick navigation"
      className="lg:hidden fixed bottom-0 inset-x-0 z-[600] grid grid-cols-5 bg-[#07070f]/95 backdrop-blur-xl border-t border-neonPink/30"
    >
      {bottom.map((b) => (
        <a
          key={b.group}
          href={`./${b.href}`}
          aria-current={current === b.group ? 'page' : undefined}
          className={`py-3.5 text-center font-orbitron font-bold text-micro tracking-[0.12em] max-[359px]:tracking-[0.02em] uppercase transition-all ${current === b.group ? 'text-neonCyan neon-text-cyan' : 'text-gray-500'}`}
        >
          {b.label}
        </a>
      ))}
    </nav>
  );
}

/** Compact footer sitemap: five short columns plus a link to the full map. */
export function FooterNav() {
  return (
    <div className="mt-6 w-full">
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-x-8 gap-y-6 text-left max-w-[760px] mx-auto">
        {groups.map((g) => (
          <div key={g.key}>
            <div className="font-orbitron text-micro tracking-[0.25em] text-neonPink mb-2">{g.label}</div>
            <div className="flex flex-col gap-1.5">
              {g.items.map((it) => (
                <a key={it.key} href={`./${it.href}`} className="text-mini text-gray-500 hover:text-neonCyan transition-colors uppercase tracking-wider font-bold">
                  {it.label}
                </a>
              ))}
            </div>
          </div>
        ))}
      </div>
      <a href="./map/" className="inline-block mt-5 text-micro text-neonOrange hover:text-neonCyan tracking-widest uppercase font-bold">All pages &rarr;</a>
    </div>
  );
}
