import { useState, useRef, useEffect, useMemo } from "react";
import {
  Globe,
  ChevronDown,
  Search,
  Check,
  Sparkles,
  AlertCircle,
  X,
} from "lucide-react";
import {
  getAllTimezones,
  POPULAR_TIMEZONES,
  parseTimezoneLabel,
} from "../utils/timezoneUtils";

export default function TimezoneSelect({
  value,
  onChange,
  detectedTimezone,
  detectionFailed = false,
  error = null,
  id = "recipient_timezone",
  disabled = false,
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [highlightedIndex, setHighlightedIndex] = useState(0);

  const containerRef = useRef(null);
  const searchInputRef = useRef(null);
  const listRef = useRef(null);

  const allTimezones = useMemo(() => getAllTimezones(), []);

  // Filter timezones based on search query
  const filteredTimezones = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) {
      return allTimezones;
    }
    return allTimezones.filter((item) => {
      return (
        item.value.toLowerCase().includes(q) ||
        item.city.toLowerCase().includes(q) ||
        item.region.toLowerCase().includes(q) ||
        item.offsetStr.toLowerCase().includes(q)
      );
    });
  }, [allTimezones, searchQuery]);

  // Current selected timezone object
  const currentSelection = useMemo(() => {
    if (!value) return null;
    return (
      allTimezones.find((item) => item.value === value) ||
      parseTimezoneLabel(value)
    );
  }, [allTimezones, value]);

  const isDetectedSelected = Boolean(
    detectedTimezone && value === detectedTimezone
  );

  const handleOpen = () => {
    setIsOpen(true);
    setHighlightedIndex(0);
    setSearchQuery("");
  };

  const handleClose = () => {
    setIsOpen(false);
    setSearchQuery("");
  };

  const toggleOpen = () => {
    if (isOpen) {
      handleClose();
    } else {
      handleOpen();
    }
  };

  // Focus search input when dropdown opens
  useEffect(() => {
    if (isOpen) {
      const timer = setTimeout(() => {
        if (searchInputRef.current) {
          searchInputRef.current.focus();
        }
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [isOpen]);

  // Close on outside click
  useEffect(() => {
    function handleClickOutside(event) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target)
      ) {
        handleClose();
      }
    }
    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
      return () => {
        document.removeEventListener("mousedown", handleClickOutside);
      };
    }
  }, [isOpen]);

  // Keyboard navigation
  const handleKeyDown = (e) => {
    if (!isOpen) {
      if (e.key === "Enter" || e.key === "ArrowDown" || e.key === " ") {
        e.preventDefault();
        handleOpen();
      }
      return;
    }

    if (e.key === "Escape") {
      e.preventDefault();
      handleClose();
      return;
    }

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlightedIndex((prev) =>
        prev < filteredTimezones.length - 1 ? prev + 1 : 0
      );
      scrollHighlightedIntoView(highlightedIndex + 1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlightedIndex((prev) =>
        prev > 0 ? prev - 1 : filteredTimezones.length - 1
      );
      scrollHighlightedIntoView(highlightedIndex - 1);
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (filteredTimezones[highlightedIndex]) {
        selectTimezone(filteredTimezones[highlightedIndex].value);
      }
    }
  };

  const scrollHighlightedIntoView = (index) => {
    if (!listRef.current) return;
    const items = listRef.current.querySelectorAll("[data-tz-option]");
    if (items[index]) {
      items[index].scrollIntoView({ block: "nearest" });
    }
  };

  const selectTimezone = (tz) => {
    onChange(tz);
    handleClose();
  };

  return (
    <div ref={containerRef} className="relative w-full">
      {/* Label and Detected Indicator */}
      <div className="flex items-center justify-between mb-1.5">
        <label
          htmlFor={id}
          className="block text-xs font-semibold uppercase tracking-wider text-gray-700"
        >
          Recipient's Timezone <span className="text-rose-500">*</span>
        </label>
        {isDetectedSelected && (
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-pink-700 bg-pink-50 border border-pink-200/80 px-2 py-0.5 rounded-full">
            <Sparkles className="w-3 h-3 text-pink-500" />
            <span>Detected location</span>
          </span>
        )}
      </div>

      {/* Trigger Button */}
      <button
        id={id}
        type="button"
        disabled={disabled}
        onClick={toggleOpen}
        onKeyDown={handleKeyDown}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        className={`w-full px-4 py-3 rounded-2xl bg-white/90 border ${
          error
            ? "border-rose-400 focus:ring-rose-400"
            : isOpen
            ? "border-pink-400 ring-2 ring-pink-300/50"
            : "border-pink-200 focus:ring-pink-400"
        } text-left text-sm flex items-center justify-between focus:outline-none focus:ring-2 shadow-sm transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <Globe className="w-4 h-4 text-pink-500 flex-shrink-0" />
          {currentSelection ? (
            <span className="text-gray-800 font-medium truncate">
              <span className="text-pink-600 font-semibold mr-1.5">
                {currentSelection.offsetStr}
              </span>
              <span>{currentSelection.value.replace(/_/g, " ")}</span>
            </span>
          ) : (
            <span className="text-gray-400">Select recipient's timezone...</span>
          )}
        </div>
        <ChevronDown
          className={`w-4 h-4 text-gray-400 flex-shrink-0 transition-transform duration-200 ${
            isOpen ? "rotate-180 text-pink-600" : ""
          }`}
        />
      </button>

      {/* Helper text explaining timezone purpose */}
      <p className="mt-1.5 text-xs text-gray-500 font-light leading-relaxed">
        Choose the timezone where the birthday recipient celebrates. The
        countdown will follow this timezone, even if visitors are somewhere
        else.
      </p>

      {/* Detection Failure Alert */}
      {detectionFailed && !value && (
        <div className="mt-2 p-2.5 rounded-xl bg-amber-50/90 border border-amber-200 text-amber-900 text-xs flex items-start gap-2">
          <AlertCircle className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
          <span>
            Location detection was unavailable. Please manually choose the
            recipient's timezone above.
          </span>
        </div>
      )}

      {/* Validation Error Feedback */}
      {error && (
        <p className="mt-1.5 text-xs text-rose-600 font-medium">{error}</p>
      )}

      {/* Searchable Dropdown Popup */}
      {isOpen && (
        <div
          role="listbox"
          tabIndex={-1}
          className="absolute z-50 left-0 right-0 mt-2 rounded-2xl bg-white/95 backdrop-blur-xl border border-pink-200/90 shadow-2xl overflow-hidden p-2.5 animate-in fade-in zoom-in-95 duration-150"
        >
          {/* Search Input Bar */}
          <div className="relative mb-2">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setHighlightedIndex(0);
              }}
              onKeyDown={handleKeyDown}
              placeholder="Search city, region, or UTC offset..."
              className="w-full pl-9 pr-8 py-2 rounded-xl bg-pink-50/60 border border-pink-100 text-xs text-gray-800 placeholder-gray-400 focus:outline-none focus:ring-1 focus:ring-pink-400 transition-all"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Quick Detected Timezone Shortcut */}
          {detectedTimezone && value !== detectedTimezone && !searchQuery && (
            <button
              type="button"
              onClick={() => selectTimezone(detectedTimezone)}
              className="w-full mb-2 px-3 py-2 rounded-xl bg-pink-50/80 hover:bg-pink-100/90 text-pink-700 text-xs font-medium flex items-center justify-between border border-pink-200/60 transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-1.5 truncate">
                <Sparkles className="w-3.5 h-3.5 text-pink-600 flex-shrink-0" />
                <span className="truncate">
                  Use detected location ({detectedTimezone})
                </span>
              </span>
              <span className="text-[10px] text-pink-600 uppercase font-semibold flex-shrink-0 ml-2">
                Auto-Detect
              </span>
            </button>
          )}

          {/* Quick Popular Bar (When not searching) */}
          {!searchQuery && (
            <div className="mb-2 pb-2 border-b border-pink-100/80">
              <span className="block text-[10px] uppercase tracking-wider font-semibold text-gray-400 mb-1 px-1">
                Popular Timezones
              </span>
              <div className="flex flex-wrap gap-1">
                {POPULAR_TIMEZONES.slice(0, 6).map((popTz) => {
                  const isSelected = value === popTz;
                  const label = popTz.split("/")[1] || popTz;
                  return (
                    <button
                      key={popTz}
                      type="button"
                      onClick={() => selectTimezone(popTz)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                        isSelected
                          ? "bg-pink-600 text-white shadow-xs"
                          : "bg-gray-50 text-gray-600 hover:bg-pink-50 hover:text-pink-700"
                      }`}
                    >
                      {label.replace(/_/g, " ")}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Scrollable Timezone Options List */}
          <div
            ref={listRef}
            className="max-h-60 overflow-y-auto space-y-0.5 overscroll-contain pr-1 focus:outline-none"
          >
            {filteredTimezones.length === 0 ? (
              <div className="py-6 text-center text-xs text-gray-500">
                No timezones found matching "{searchQuery}"
              </div>
            ) : (
              filteredTimezones.map((item, idx) => {
                const isSelected = value === item.value;
                const isHighlighted = idx === highlightedIndex;
                const isDetected = detectedTimezone === item.value;

                return (
                  <div
                    key={item.value}
                    data-tz-option
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => selectTimezone(item.value)}
                    onMouseEnter={() => setHighlightedIndex(idx)}
                    className={`px-3 py-2 rounded-xl text-xs flex items-center justify-between cursor-pointer transition-colors ${
                      isSelected
                        ? "bg-pink-500 text-white font-medium shadow-xs"
                        : isHighlighted
                        ? "bg-pink-50 text-gray-900"
                        : "text-gray-700 hover:bg-pink-50/70"
                    }`}
                  >
                    <div className="flex items-center gap-2 truncate">
                      <span className="truncate">
                        {item.value.replace(/_/g, " ")}
                      </span>
                      {isDetected && !isSelected && (
                        <span className="text-[10px] font-semibold text-pink-600 bg-pink-100/80 px-1.5 py-0.2 rounded">
                          Detected
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0 ml-2">
                      <span
                        className={`text-[11px] ${
                          isSelected ? "text-pink-100" : "text-gray-400"
                        }`}
                      >
                        {item.offsetStr}
                      </span>
                      {isSelected && (
                        <Check className="w-3.5 h-3.5 text-white flex-shrink-0" />
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
