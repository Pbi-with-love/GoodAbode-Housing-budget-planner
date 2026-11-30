import { useEffect, useRef, useState } from "react";
import type { Destination } from "../types/transport";
import { resolveDestination } from "../data/destinations";
import { searchDestinations } from "../services/destinationService";
import "./DestinationSearch.css";

type Props = { value: string; campuses: Destination[]; onChange: (id: string) => void };
export default function DestinationSearch({ value, campuses, onChange }: Props) {
  const selected = resolveDestination(value);
  const [query, setQuery] = useState(selected?.displayName ?? "");
  const [results, setResults] = useState<Destination[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [searched, setSearched] = useState(false);
  const [open, setOpen] = useState(false);
  const request = useRef<AbortController | null>(null);
  const currentId = useRef(value);
  useEffect(() => {
    if (currentId.current !== value) {
      currentId.current = value;
      setQuery(resolveDestination(value)?.displayName ?? "");
      setOpen(false); setSearched(false); setError("");
    }
  }, [value]);
  useEffect(() => () => request.current?.abort(), []);
  async function search() {
    if (query.trim().length < 3) { setError("Enter at least 3 characters."); return; }
    request.current?.abort();
    const controller = new AbortController(); request.current = controller;
    setLoading(true); setError(""); setOpen(true);
    try { const items = await searchDestinations(query, controller.signal); if (!controller.signal.aborted) { setResults(items); setSearched(true); } }
    catch (err) { if (!controller.signal.aborted) setError(err instanceof Error ? err.message : "Search unavailable. Choose a campus or try again."); }
    finally { if (!controller.signal.aborted) setLoading(false); }
  }
  function choose(item: Destination) {
    request.current?.abort(); setLoading(false);
    setQuery(item.displayName); setOpen(false); setError(""); currentId.current = item.id; onChange(item.id);
  }
  const shortcuts = campuses.filter(item => !query || item.displayName.toLowerCase().includes(query.toLowerCase()));
  return <div className="destination-search">
    <label htmlFor="housing-destination">Destination</label>
    <div className="destination-search__controls">
      <input id="housing-destination" type="search" value={query} placeholder="Search an address or place" autoComplete="off"
        onFocus={() => setOpen(true)} onChange={event => { request.current?.abort(); setLoading(false); setQuery(event.target.value); setSearched(false); setResults([]); setError(""); setOpen(true); if (value) { currentId.current = ""; onChange(""); } }}
        onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); void search(); } else if (event.key === "Escape") setOpen(false); }} />
      <button type="button" disabled={loading} onClick={() => void search()}>{loading ? "Searching…" : "Find destination"}</button>
      {query && <button type="button" aria-label="Clear destination" onClick={() => { request.current?.abort(); setQuery(""); setResults([]); setOpen(false); setError(""); setLoading(false); currentId.current = ""; onChange(""); }}>×</button>}
    </div>
    {error && <p className="destination-search__error" role="alert">{error}</p>}
    {open && <div className="destination-search__results">
      {shortcuts.length > 0 && <div><p>Campus shortcuts</p><ul>{shortcuts.map(item => <li key={item.id}><button type="button" onClick={() => choose(item)}>{item.displayName}</button></li>)}</ul></div>}
      {results.length > 0 && <ul aria-label="Destination results">{results.map(item => <li key={item.id}><button type="button" onClick={() => choose(item)}>{item.displayName}</button></li>)}</ul>}
      {searched && !loading && !error && results.length === 0 && <p role="status">No places found. Try a street, city or landmark.</p>}
      <small>Place search: <a href="https://photon.komoot.io" target="_blank" rel="noreferrer">Photon</a> · © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a></small>
    </div>}
    {!open && selected && <p className="destination-search__selected">Selected: {selected.displayName}</p>}
    {!selected && query && !loading && <p className="destination-search__hint">Choose a search result before pressing Search.</p>}
  </div>;
}
