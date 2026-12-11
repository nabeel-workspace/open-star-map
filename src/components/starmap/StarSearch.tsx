import { useState, useRef, useEffect } from "react";
import { Search, MapPin } from "lucide-react";
import type { Star } from "@/lib/starmap/types";

interface Props {
  searchStars: (query: string) => Star[];
  onSelect: (star: Star) => void;
}

export function StarSearch({ searchStars, onSelect }: Props) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Star[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setQuery(val);
    if (val.length > 0) {
      setResults(searchStars(val));
      setIsOpen(true);
    } else {
      setResults([]);
      setIsOpen(false);
    }
  };

  return (
    <div ref={containerRef} className="z-60 w-full flex-1">
      <div className="relative">
        <div className="flex items-center rounded-full border border-[#86868b]/30 bg-[#272729]/80 px-4 py-2.5 shadow-2xl backdrop-blur-md transition-all focus-within:border-[#0071e3]/50 focus-within:bg-[#1d1d1f]/90">
          <Search className="mr-3 h-5 w-5 text-[#6e6e73]" />
          <input
            type="text"
            placeholder="Search Sirius, Polaris, HIP 1234..."
            className="w-full bg-transparent text-[14px] font-medium text-[#f5f5f7] placeholder-[#6e6e73] outline-none"
            value={query}
            onChange={handleInputChange}
            onFocus={() => {
              if (query.length > 0) setIsOpen(true);
            }}
          />
        </div>

        {/* Dropdown Results */}
        {isOpen && results.length > 0 && (
          <div className="absolute top-full mt-2 max-h-64 w-full overflow-hidden overflow-y-auto rounded-[18px] border border-[#86868b]/30 bg-[#1d1d1f]/90 shadow-2xl backdrop-blur-[20px]">
            {results.map((star) => (
              <button
                key={star.id}
                className="group flex w-full items-center justify-between border-b border-[#424245]/50 px-4 py-3 text-left transition-colors last:border-0 hover:bg-[#2a2a2c]"
                onClick={() => {
                  onSelect(star);
                  const namePart = star.name || `Star ID: ${star.id}`;
                  setQuery(namePart);
                  setIsOpen(false);
                }}
              >
                <div>
                  <div className="text-[14px] font-medium text-[#f5f5f7]">
                    {star.name || `Star ID: ${star.id}`}
                  </div>
                  <div className="mt-0.5 text-xs text-[#6e6e73]">
                    {star.conName || star.con
                      ? `Constellation: ${star.conName || star.con} (${(star.con || "").toUpperCase()})`
                      : "Deep Space"}{" "}
                    • Mag: {Number(star.mag ?? 0).toFixed(2)}
                  </div>
                </div>
                <MapPin className="h-4 w-4 translate-x-2 transform text-[#0071e3] opacity-0 transition-opacity duration-300 group-hover:translate-x-0 group-hover:opacity-100" />
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
