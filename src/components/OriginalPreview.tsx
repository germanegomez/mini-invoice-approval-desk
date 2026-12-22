"use client";

import { useEffect, useRef, useState } from "react";
import { ExternalLink, RotateCw, X, ZoomIn, ZoomOut } from "lucide-react";
import { rowBorder, secondary } from "./deskStyles";

export interface OriginalPage {
  src: string;
  fileHash: string;
  page: number;
  printedPage?: number;
}

export interface FieldLocation {
  precision: "exact" | "block" | "page";
  page: number;
  bounds?: readonly number[];
}

export interface SelectedLocation {
  fileHash?: string;
  location?: FieldLocation;
}

interface PageView {
  zoom: number;
  turns: number;
}

function LoadedPage({ page, selection, fallback, view }: {
  page: OriginalPage; selection?: SelectedLocation; fallback: React.ReactNode;
  view: PageView;
}) {
  const [ratio, setRatio] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const marker = useRef<HTMLSpanElement>(null);
  const location = selection?.fileHash === page.fileHash ? selection.location : undefined;
  const bounds = ratio && location?.page === page.page &&
    (location.precision === "exact" || location.precision === "block") ? location.bounds : undefined;
  const verified = bounds?.length === 4 && bounds.every(n => Number.isFinite(n) && n >= 0 && n <= 1) &&
    bounds[0] < bounds[2] && bounds[1] < bounds[3];
  useEffect(() => {
    if (verified) marker.current?.scrollIntoView({block: "nearest", inline: "nearest"});
  }, [verified, location, view.zoom, view.turns]);
  if (failed) return fallback;
  const sideways = view.turns % 2 === 1;
  const aspect = ratio ?? 1;
  return <div className="min-h-0 min-w-0 flex-1 overflow-auto bg-zinc-100 dark:bg-zinc-800">
    <div className="relative overflow-hidden" style={{width:view.zoom+"%",aspectRatio:sideways ? 1/aspect : aspect}}>
      {/* Image and marker share the unrotated surface. Its parent reserves the rotated scroll area. */}
      <div className="absolute origin-top-left" style={{width:sideways ? aspect*100+"%" : "100%",
        left:view.turns===1 || view.turns===2 ? "100%" : 0, top:view.turns>=2 ? "100%" : 0,
        transform:`rotate(${view.turns*90}deg)`}}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={page.src} alt={`Original invoice, page ${page.printedPage ?? page.page}`} className="block h-auto w-full"
        onLoad={event => setRatio(event.currentTarget.naturalWidth/event.currentTarget.naturalHeight)}
        onError={() => setFailed(true)} />
      {verified && <span ref={marker} aria-hidden="true" data-original-highlight=""
        className="pointer-events-none absolute bg-red-600/25"
        style={{left: bounds[0]*100+"%", top: bounds[1]*100+"%", width: (bounds[2]-bounds[0])*100+"%", height: (bounds[3]-bounds[1])*100+"%"}} />}
      </div>
    </div>
    {selection && ratio && !verified &&
      <p role="status" className="px-3 py-2 text-xs text-zinc-600 dark:text-zinc-300">
        {location?.precision === "page" && location.page === page.page ? "Exact location unverified" : "Location unverified"}
      </p>}
  </div>;
}

function VerifiedPage(props: {page: OriginalPage; selection?: SelectedLocation; fallback: React.ReactNode; view: PageView}) {
  const {page, selection, fallback} = props;
  const [result, setResult] = useState<string | "denied" | "fallback" | null>(null);
  useEffect(() => {
    let active = true;
    let attempt: AbortController | undefined;
    let displayed: string | undefined;
    async function recheck() {
      attempt?.abort();
      const current = new AbortController();
      attempt = current;
      setResult(null);
      if (displayed) URL.revokeObjectURL(displayed);
      displayed = undefined;
      if (document.hidden) return;
      try {
        const response = await fetch(page.src,{credentials:"same-origin",cache:"no-store",redirect:"error",signal:current.signal});
        if (!active || current.signal.aborted) return;
        if (!response.ok) {
          setResult([401,403,404].includes(response.status) ? "denied" : "fallback");
          return;
        }
        if (response.headers.get("Content-Type") !== "image/png" ||
            response.headers.get("X-Original-SHA256") !== page.fileHash ||
            response.headers.get("X-Original-Page") !== String(page.page)) {
          setResult("fallback");
          return;
        }
        const image = await response.blob();
        if (!active || current.signal.aborted) return;
        displayed = URL.createObjectURL(image);
        setResult(displayed);
      } catch {
        if (active && !current.signal.aborted) setResult("fallback");
      }
    }
    void recheck();
    const timer = window.setInterval(recheck,30000);
    window.addEventListener("focus",recheck);
    window.addEventListener("pageshow",recheck);
    document.addEventListener("visibilitychange",recheck);
    return () => {
      active = false;
      attempt?.abort();
      if (displayed) URL.revokeObjectURL(displayed);
      clearInterval(timer);
      window.removeEventListener("focus",recheck);
      window.removeEventListener("pageshow",recheck);
      document.removeEventListener("visibilitychange",recheck);
    };
  }, [page.src,page.fileHash,page.page]);
  if (result === "denied") return <p role="status" className="p-3 text-xs text-zinc-500">Original unavailable</p>;
  if (result === "fallback") return fallback;
  return result ? <LoadedPage key={result} page={{...page,src:result}} selection={selection} fallback={fallback} view={props.view}/> : null;
}

export function OriginalPreview({ url, close, page, selection }: {
  url: string; close(): void; page?: OriginalPage; selection?: SelectedLocation;
}) {
  const closeButton = useRef<HTMLButtonElement>(null);
  const [zoom,setZoom] = useState(100);
  const [turns,setTurns] = useState(0);
  useEffect(() => { closeButton.current?.focus(); }, []);
  const drive = <iframe title="Original invoice in Google Drive" src={url + (url.includes("?") ? "&" : "?") + "preview=1"} referrerPolicy="no-referrer"
    className="min-h-0 w-full flex-1 border-0 bg-zinc-100 dark:bg-zinc-800" />;
  return <section aria-label="Original preview" className="absolute inset-0 z-10 flex min-h-0 flex-col bg-white dark:bg-zinc-950 md:static md:w-[52%] md:border-r border-zinc-200 dark:border-zinc-800">
    <div className={`flex items-center gap-3 p-3 text-sm ${rowBorder}`}>
      <strong className="mr-auto">Original preview</strong>
      {page && <div role="group" aria-label="Page view" className="flex items-center gap-1">
        <button type="button" className={secondary} aria-label="Zoom out" disabled={zoom===50}
          onClick={() => setZoom(n=>Math.max(50,n-25))}><ZoomOut size={15}/></button>
        <span className="min-w-9 text-center font-mono text-xs tabular-nums">{zoom}%</span>
        <button type="button" className={secondary} aria-label="Zoom in" disabled={zoom===250}
          onClick={() => setZoom(n=>Math.min(250,n+25))}><ZoomIn size={15}/></button>
        <button type="button" className={secondary} aria-label="Rotate clockwise"
          onClick={() => setTurns(n=>(n+1)%4)}><RotateCw size={15}/></button>
      </div>}
      <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 md:hidden">Open original <ExternalLink size={15}/></a>
      <button ref={closeButton} onClick={close} className="rounded p-1 hover:bg-zinc-200 dark:hover:bg-zinc-700" aria-label="Close preview"><X size={18}/></button>
    </div>
    {selection && !page && <p role="status" className={`px-3 py-2 text-xs text-zinc-600 dark:text-zinc-300 ${rowBorder}`}>Location unverified</p>}
    {page ? <VerifiedPage key={JSON.stringify([url,page.fileHash,page.page,page.src])}
      page={page} selection={selection} view={{zoom,turns}} fallback={<>
        <p role="status" className={`px-3 py-2 text-xs text-zinc-600 dark:text-zinc-300 ${rowBorder}`}>Location unverified</p>
        {drive}</>} /> : drive}
  </section>;
}
