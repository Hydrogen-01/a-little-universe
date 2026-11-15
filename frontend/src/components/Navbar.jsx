import { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Sparkles, Menu, X, ArrowRight } from "lucide-react";
import platformConfig from "../config/platformConfig";
import creatorHistoryService from "../services/creatorHistoryService";

export default function Navbar() {
  const [isScrolled, setIsScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [historyCount, setHistoryCount] = useState(() => {
    try {
      return creatorHistoryService.getStoredUniverses().length;
    } catch {
      return 0;
    }
  });
  const navigate = useNavigate();

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 20);
    };
    window.addEventListener("scroll", handleScroll);
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  useEffect(() => {
    const updateCount = () => {
      try {
        setHistoryCount(creatorHistoryService.getStoredUniverses().length);
      } catch {
        setHistoryCount(0);
      }
    };
    window.addEventListener("alu_history_updated", updateCount);
    return () => window.removeEventListener("alu_history_updated", updateCount);
  }, []);

  const handleMyUniversesClick = (e) => {
    if (window.location.pathname === "/") {
      const el = document.getElementById("my-universes");
      if (el) {
        e.preventDefault();
        el.scrollIntoView({ behavior: "smooth" });
        return;
      }
    }
  };

  return (
    <header
      className={`fixed top-0 inset-x-0 z-40 transition-all duration-300 ${
        isScrolled
          ? "bg-white/80 backdrop-blur-md border-b border-pink-100/70 shadow-sm py-3"
          : "bg-transparent py-5"
      }`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between">
          {/* Brand Logo & Name */}
          <Link
            to="/"
            className="flex items-center gap-2.5 group focus:outline-none"
            aria-label="A Little Universe Homepage"
          >
            <div className="w-9 h-9 rounded-full bg-gradient-to-tr from-pink-400 via-rose-400 to-purple-400 flex items-center justify-center shadow-md shadow-pink-300/40 group-hover:scale-105 transition-transform">
              <Sparkles className="w-5 h-5 text-white" />
            </div>
            <div className="flex flex-col text-left">
              <span className="font-serif text-lg sm:text-xl font-semibold tracking-tight text-gray-900 group-hover:text-pink-700 transition-colors">
                {platformConfig.brand.name}
              </span>
              <span className="text-[10px] uppercase tracking-widest text-pink-600/70 font-semibold font-sans hidden sm:block">
                By {platformConfig.brand.creatorName}
              </span>
            </div>
          </Link>

          {/* Desktop Navigation Links */}
          <nav className="hidden md:flex items-center gap-8 text-sm font-medium text-gray-600">
            {platformConfig.navigation.map((item) => (
              <a
                key={item.label}
                href={item.href}
                className="hover:text-pink-600 transition-colors"
              >
                {item.label}
              </a>
            ))}
            <Link
              to="/dashboard"
              onClick={handleMyUniversesClick}
              className="relative inline-flex items-center gap-1.5 hover:text-pink-600 transition-colors group"
            >
              <span>My Universes</span>
              {historyCount > 0 && (
                <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 text-[10px] font-bold rounded-full bg-pink-100 text-pink-700 border border-pink-200 group-hover:bg-pink-200 transition-colors">
                  {historyCount}
                </span>
              )}
            </Link>
          </nav>

          {/* Right Action CTA */}
          <div className="hidden sm:flex items-center gap-4">
            <button
              type="button"
              onClick={() => navigate("/create")}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-sm font-medium text-white shadow-md shadow-pink-500/20 bg-gradient-to-r from-pink-500 via-rose-500 to-purple-500 hover:from-pink-600 hover:via-rose-600 hover:to-purple-600 transition-all transform hover:-translate-y-0.5 cursor-pointer"
            >
              <span>Create Surprise</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          {/* Mobile Hamburger Button */}
          <div className="flex md:hidden items-center gap-2">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="p-2 rounded-xl text-gray-600 hover:text-pink-600 hover:bg-pink-50 transition-colors"
              aria-label="Toggle Navigation Menu"
            >
              {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>
          </div>
        </div>

        {/* Mobile Dropdown Menu */}
        {mobileMenuOpen && (
          <div className="md:hidden mt-3 p-4 rounded-2xl bg-white/95 backdrop-blur-xl border border-pink-100 shadow-xl flex flex-col gap-3 animate-in fade-in slide-in-from-top-2 duration-200">
            {platformConfig.navigation.map((item) => (
              <a
                key={item.label}
                href={item.href}
                onClick={() => setMobileMenuOpen(false)}
                className="px-3 py-2 rounded-lg text-sm font-medium text-gray-700 hover:text-pink-700 hover:bg-pink-50 transition-colors"
              >
                {item.label}
              </a>
            ))}
            <Link
              to="/dashboard"
              onClick={(e) => {
                setMobileMenuOpen(false);
                handleMyUniversesClick(e);
              }}
              className="px-3 py-2 rounded-lg text-sm font-medium text-gray-700 hover:text-pink-700 hover:bg-pink-50 transition-colors flex items-center justify-between"
            >
              <span>My Universes</span>
              {historyCount > 0 && (
                <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 text-[10px] font-bold rounded-full bg-pink-100 text-pink-700 border border-pink-200">
                  {historyCount}
                </span>
              )}
            </Link>
            <div className="pt-2 border-t border-pink-100">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  navigate("/create");
                }}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-full text-sm font-medium text-white bg-gradient-to-r from-pink-500 to-rose-500 shadow-sm"
              >
                <span>Create Your Birthday Surprise</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>
    </header>
  );
}
