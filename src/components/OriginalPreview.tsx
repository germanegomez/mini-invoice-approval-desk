"use client";

import { useEffect, useRef, useState } from "react";
import { ExternalLink, X } from "lucide-react";
import { rowBorder } from "./deskStyles";

export interface OriginalPage {
  src: string;
  fileHash: string;
  page: number;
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

function VerifiedPage({ page, selection, fallback }: {
  page: OriginalPage; selection?: SelectedLocation; fallback: React.ReactNode;
}) {
  const [load, setLoad] = useState<"loading" | "loaded" | "error">("loading");
  const marker = useRef<HTMLSpanElement>(null);
  const location = selection?.fileHash === page.fileHash ? selection.location : undefined;
  const bounds = load === "loaded" && location?.page === page.page &&
    (location.precision === "exact" || location.precision === "block") ? location.bounds : undefined;
  const verified = bounds?.length === 4 && bounds.every(n => Number.isFinite(n) && n >= 0 && n <= 1) &&
    bounds[0] < bounds[2] && bounds[1] < bounds[3];
  useEffect(() => {
    if (verified) marker.current?.scrollIntoView({block: "nearest", inline: "nearest"});
  }, [verified, location]);
  if (load === "error") return fallback;
  return <div className="min-h-0 flex-1 overflow-auto bg-zinc-100 dark:bg-zinc-800">
    <div className="relative">
      {/* Keep the highlight and the original on the same unpadded page surface. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={page.src} alt={`Original invoice, page ${page.page}`} className="block h-auto w-full"
        onLoad={() => setLoad("loaded")} onError={() => setLoad("error")} />
      {verified && <span ref={marker} aria-hidden="true" data-original-highlight=""
        className="pointer-events-none absolute bg-red-600/25"
        style={{left: bounds[0]*100+"%", top: bounds[1]*100+"%", width: (bounds[2]-bounds[0])*100+"%", height: (bounds[3]-bounds[1])*100+"%"}} />}
    </div>
    {selection && load === "loaded" && !verified &&
      <p role="status" className="px-3 py-2 text-xs text-zinc-600 dark:text-zinc-300">
        {location?.precision === "page" && location.page === page.page ? "Exact location unverified" : "Location unverified"}
      </p>}
  </div>;
}

export function OriginalPreview({ url, close, page, selection }: {
  url: string; close(): void; page?: OriginalPage; selection?: SelectedLocation;
}) {
  const closeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => { closeButton.current?.focus(); }, []);
  const drive = <iframe title="Original invoice in Google Drive" src={url + "?preview=1"} referrerPolicy="no-referrer"
    className="min-h-0 w-full flex-1 border-0 bg-zinc-100 dark:bg-zinc-800" />;
  return <section aria-label="Original preview" className="absolute inset-0 z-10 flex min-h-0 flex-col bg-white dark:bg-zinc-950 md:static md:w-[52%] md:border-r border-zinc-200 dark:border-zinc-800">
    <div className={`flex items-center gap-3 p-3 text-sm ${rowBorder}`}>
      <strong className="mr-auto">Original preview</strong>
      <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 md:hidden">Open original <ExternalLink size={15}/></a>
      <button ref={closeButton} onClick={close} className="rounded p-1 hover:bg-zinc-200 dark:hover:bg-zinc-700" aria-label="Close preview"><X size={18}/></button>
    </div>
    {selection && !page && <p role="status" className={`px-3 py-2 text-xs text-zinc-600 dark:text-zinc-300 ${rowBorder}`}>Location unverified</p>}
    {page ? <VerifiedPage key={JSON.stringify([url,page.fileHash,page.page,page.src])}
      page={page} selection={selection} fallback={drive} /> : drive}
  </section>;
}
