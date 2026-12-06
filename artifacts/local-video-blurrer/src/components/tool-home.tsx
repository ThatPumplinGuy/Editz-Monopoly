import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  AudioLines,
  Check,
  ChevronRight,
  CircleHelp,
  Clapperboard,
  Clock3,
  Download,
  Focus,
  Film,
  Search,
  Sparkles,
  WandSparkles,
  X,
} from "lucide-react";
import "./tool-home.css";

export type ToolState = "ready" | "setup-required" | "coming-soon";

export type Tool = {
  id: string;
  name: string;
  category: string;
  description: string;
  state: ToolState;
};

type ToolHomeProps = {
  onOpenTool: (id: string) => void;
};

const tools: Tool[] = [
  {
    id: "blur",
    name: "Blur Video",
    category: "Edit",
    description: "Soften a face, sign, or the whole frame with precise timing.",
    state: "ready",
  },
  {
    id: "trim-video",
    name: "Trim Video",
    category: "Edit",
    description: "Cut a clip down to exactly the moments you want to keep.",
    state: "coming-soon",
  },
  {
    id: "crop-video",
    name: "Crop & Reframe",
    category: "Edit",
    description: "Recompose a shot for every screen and social format.",
    state: "coming-soon",
  },
  {
    id: "resize-video",
    name: "Resize Video",
    category: "Edit",
    description: "Change dimensions without leaving your local workspace.",
    state: "coming-soon",
  },
  {
    id: "add-subtitles",
    name: "Add Subtitles",
    category: "Polish",
    description: "Make dialogue easier to follow with clean, readable captions.",
    state: "coming-soon",
  },
  {
    id: "remove-audio",
    name: "Remove Audio",
    category: "Polish",
    description: "Silence a clip while keeping its picture intact.",
    state: "coming-soon",
  },
  {
    id: "compress-video",
    name: "Compress Video",
    category: "Polish",
    description: "Make a lighter file for sharing, sending, and storing.",
    state: "coming-soon",
  },
  {
    id: "youtube-downloader",
    name: "4K YouTube Video Downloader",
    category: "Download",
    description: "Cobalt can identify YouTube videos, but streaming downloads need a session helper.",
    state: "setup-required",
  },
  {
    id: "extract-audio",
    name: "Extract Audio",
    category: "Download",
    description: "Pull a clean audio track from a video file.",
    state: "coming-soon",
  },
  {
    id: "thumbnail-maker",
    name: "Thumbnail Maker",
    category: "Create",
    description: "Turn a frame into a polished cover image.",
    state: "coming-soon",
  },
  {
    id: "gif-maker",
    name: "Video to GIF",
    category: "Create",
    description: "Capture a short moment as a shareable looping GIF.",
    state: "coming-soon",
  },
  {
    id: "video-converter",
    name: "Format Converter",
    category: "Create",
    description: "Prepare a clip in the format your project needs.",
    state: "coming-soon",
  },
];

type ShelfDefinition = {
  id: string;
  title: string;
  note: string;
  category?: string;
  toolIds?: string[];
};

const shelves: ShelfDefinition[] = [
  {
    id: "recommended",
    title: "Recommended tools",
    note: "A curated starting set—not based on personal usage data.",
    toolIds: ["blur", "youtube-downloader"],
  },
  { id: "edit", title: "Shape the clip", note: "Small edits, right where you need them.", category: "Edit" },
  { id: "polish", title: "Make it feel finished", note: "The details that make a good cut land.", category: "Polish" },
  { id: "download", title: "Bring in your source", note: "Start with the footage you want to work with.", category: "Download" },
  { id: "create", title: "Make something new", note: "Useful finishing touches are on the way.", category: "Create" },
];

function ToolGlyph({ id, category }: { id: string; category: string }) {
  if (id === "blur") return <Focus aria-hidden="true" />;
  if (id === "youtube-downloader") return <ArrowDownToLine aria-hidden="true" />;
  if (category === "Edit") return <Clapperboard aria-hidden="true" />;
  if (category === "Polish") return <WandSparkles aria-hidden="true" />;
  if (category === "Download") return <Download aria-hidden="true" />;
  if (id === "gif-maker") return <Film aria-hidden="true" />;
  if (id === "thumbnail-maker") return <Sparkles aria-hidden="true" />;
  return <AudioLines aria-hidden="true" />;
}

function ToolCard({ tool, onOpenTool }: { tool: Tool; onOpenTool: (id: string) => void }) {
  const isReady = tool.state === "ready";
  const requiresSetup = tool.state === "setup-required";
  const canOpen = isReady || requiresSetup;
  const CardTag = canOpen ? "button" : "article";

  return (
    <CardTag
      {...(canOpen ? { type: "button" as const, onClick: () => onOpenTool(tool.id) } : {})}
      className={`tool-home-card${isReady ? " is-ready" : requiresSetup ? " is-setup" : " is-coming"}`}
      data-testid={`card-tool-${tool.id}`}
      aria-label={canOpen ? `Open ${tool.name}` : undefined}
      aria-disabled={!canOpen || undefined}
    >
      <div className={`tool-card-art tool-card-art-${tool.id}`} aria-hidden="true">
        <span className="tool-card-art-grid" />
        <span className="tool-glyph"><ToolGlyph id={tool.id} category={tool.category} /></span>
        <span className="tool-card-index">{tool.id === "blur" ? "01" : tool.id === "youtube-downloader" ? "02" : "—"}</span>
        {canOpen && <span className="tool-card-open"><ChevronRight size={15} aria-hidden="true" /></span>}
      </div>
      <div className="tool-card-copy">
        <div className="tool-card-heading">
          <h3>{tool.name}</h3>
          <span className={`tool-state ${isReady ? "tool-state-ready" : ""}`} data-testid={`status-tool-${tool.id}`}>
            {isReady ? <><Check size={11} aria-hidden="true" /> Ready</> : requiresSetup ? "Setup required" : "Coming soon"}
          </span>
        </div>
        <p>{tool.description}</p>
      </div>
    </CardTag>
  );
}

function ToolShelf({
  title,
  note,
  shelfId,
  items,
  onOpenTool,
}: {
  title: string;
  note: string;
  shelfId: string;
  items: Tool[];
  onOpenTool: (id: string) => void;
}) {
  const railRef = useRef<HTMLDivElement>(null);

  const moveRail = (direction: -1 | 1) => {
    railRef.current?.scrollBy({ left: direction * 340, behavior: "smooth" });
  };

  const handleRailKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      event.preventDefault();
      moveRail(event.key === "ArrowRight" ? 1 : -1);
    }
  };

  return (
    <section className="tool-shelf" aria-labelledby={`shelf-title-${shelfId}`} data-testid={`shelf-${shelfId}`}>
      <div className="tool-shelf-heading">
        <div>
          <div className="tool-shelf-kicker">{String(shelves.findIndex((shelf) => shelf.id === shelfId) + 1).padStart(2, "0")} / TOOL SHELF</div>
          <h2 id={`shelf-title-${shelfId}`}>{title}</h2>
          <p>{note}</p>
        </div>
        <div className="shelf-controls" aria-label={`${title} shelf controls`}>
          <button type="button" onClick={() => moveRail(-1)} aria-label={`Scroll ${title} left`} data-testid={`button-scroll-left-${shelfId}`}>
            <ArrowLeft size={16} aria-hidden="true" />
          </button>
          <button type="button" onClick={() => moveRail(1)} aria-label={`Scroll ${title} right`} data-testid={`button-scroll-right-${shelfId}`}>
            <ArrowRight size={16} aria-hidden="true" />
          </button>
        </div>
      </div>
      <div
        ref={railRef}
        className="tool-shelf-rail"
        role="region"
        aria-label={`${title} tools`}
        tabIndex={0}
        onKeyDown={handleRailKeyDown}
        data-testid={`rail-${shelfId}`}
      >
        {items.map((tool) => <ToolCard key={tool.id} tool={tool} onOpenTool={onOpenTool} />)}
      </div>
    </section>
  );
}

export function ToolHome({ onOpenTool }: ToolHomeProps) {
  const [query, setQuery] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const normalizedQuery = query.trim().toLocaleLowerCase();

  useEffect(() => {
    const handleShortcut = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))) return;
      event.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, []);

  const filteredTools = useMemo(
    () => tools.filter((tool) =>
      `${tool.name} ${tool.category} ${tool.description} ${
        tool.state === "coming-soon" ? "coming soon" : tool.state === "setup-required" ? "setup required" : "ready"
      }`
        .toLocaleLowerCase()
        .includes(normalizedQuery),
    ),
    [normalizedQuery],
  );

  const handleSearchAction = () => {
    searchRef.current?.focus();
    searchRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  return (
    <main className="tool-home" data-testid="tool-home">
      <header className="tool-home-header">
          <button className="tool-home-brand" type="button" onClick={() => onOpenTool("home")} aria-label="Editz' Monopoly home" data-testid="link-tool-home">
            <img className="tool-home-logo" src={`${import.meta.env.BASE_URL}logo.png`} alt="" />
          <span className="tool-home-brand-copy">
            <strong>Editz' Monopoly</strong>
            <small>LOCAL VIDEO TOOLKIT</small>
          </span>
          </button>
        <div className="tool-home-header-actions">
          <span className="tool-local-label" data-testid="status-local-processing">VIDEO EDITING TOOLS</span>
          <button type="button" className="tool-search-action" onClick={handleSearchAction} data-testid="button-search-tools">
            <Search size={15} aria-hidden="true" />
            Search Tools
            <kbd>/</kbd>
          </button>
        </div>
      </header>

      <section className="tool-home-intro" aria-labelledby="tool-home-title">
        <div className="tool-intro-copy">
          <div className="tool-eyebrow"><span />YOUR EDITING TOOLKIT</div>
          <h1 id="tool-home-title">The right tool<br /><em>for the next cut.</em></h1>
          <p>Good work starts with a small, useful tool. Pick one and get straight to it.</p>
        </div>
        <div className="tool-intro-stamp" aria-hidden="true">
          <span>MADE FOR</span><strong>THE<br />MAKERS</strong><i>LOCAL BY DESIGN</i>
        </div>
        <div className="tool-intro-index" aria-hidden="true">EM—01</div>
      </section>

      <section className="tool-library" aria-label="Tool library">
        <div className="tool-library-topline">
          <div className="tool-library-title">
            <span className="tool-library-marker" />
            <h2>Tool library</h2>
            <span className="tool-count" data-testid="text-tool-count">{filteredTools.length} TOOLS</span>
          </div>
          <div className="tool-library-search">
            <Search size={16} aria-hidden="true" />
            <input
              ref={searchRef}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Find a tool"
              aria-label="Search tools"
              data-testid="input-search-tools"
            />
            {query && (
              <button type="button" onClick={() => setQuery("")} aria-label="Clear search" data-testid="button-clear-search">
                <X size={14} aria-hidden="true" />
              </button>
            )}
            <kbd>/</kbd>
          </div>
        </div>

        {normalizedQuery ? (
          <section className="tool-search-results" aria-live="polite" data-testid="search-results">
            <div className="tool-shelf-heading search-results-heading">
              <div>
                <div className="tool-shelf-kicker">MATCHING THE SEARCH</div>
                <h2>Results for “{query.trim()}”</h2>
                <p>{filteredTools.length} {filteredTools.length === 1 ? "tool" : "tools"} in the library</p>
              </div>
            </div>
            {filteredTools.length > 0 ? (
              <div className="tool-search-grid">
                {filteredTools.map((tool) => <ToolCard key={tool.id} tool={tool} onOpenTool={onOpenTool} />)}
              </div>
            ) : (
              <div className="tool-empty-state" data-testid="text-search-empty">
                <CircleHelp size={22} aria-hidden="true" />
                <div><strong>No tools found</strong><p>Try another name, category, or “coming soon”.</p></div>
              </div>
            )}
          </section>
        ) : (
          <div className="tool-shelves">
            {shelves.map((shelf) => {
              const shelfTools = shelf.toolIds
                ? shelf.toolIds
                    .map((id) => tools.find((tool) => tool.id === id))
                    .filter((tool): tool is Tool => Boolean(tool))
                : tools.filter((tool) => tool.category === shelf.category);

              return (
                <ToolShelf
                  key={shelf.id}
                  shelfId={shelf.id}
                  title={shelf.title}
                  note={shelf.note}
                  items={shelfTools}
                  onOpenTool={onOpenTool}
                />
              );
            })}
          </div>
        )}
      </section>

      <footer className="tool-home-footer">
        <div><span className="footer-spark"><Sparkles size={13} aria-hidden="true" /></span><span>More useful tools, on their way.</span></div>
        <span className="footer-local"><Clock3 size={12} aria-hidden="true" /> A little library in progress</span>
      </footer>
    </main>
  );
}

export default ToolHome;
