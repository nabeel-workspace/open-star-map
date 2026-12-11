import { StarMapCanvas } from "@/components/starmap/StarMapCanvas";

/** Reads the map options from the URL query string. */
function readSearch() {
  const params = new URLSearchParams(window.location.search);
  const starId = params.get("star-id") || params.get("starId") || undefined;
  const hideUI = params.get("hide-ui") || params.get("hideUI") || undefined;
  const zoom = parseFloat(params.get("zoom") || "") || undefined;

  return { starId, hideUI: Boolean(hideUI), zoom };
}

export default function App() {
  const { starId, hideUI, zoom } = readSearch();

  return (
    <div className="relative h-full w-full overflow-hidden">
      <StarMapCanvas starId={starId} hideUI={hideUI} zoom={zoom} />
    </div>
  );
}
