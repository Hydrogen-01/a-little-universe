import { Link } from "react-router-dom";
import { Sparkles, Heart } from "lucide-react";
import platformConfig from "../config/platformConfig";
import BackendStatus from "./BackendStatus";

export default function Footer() {
  const currentYear = new Date().getFullYear();

  return (
    <footer className="relative z-10 bg-white/70 backdrop-blur-md border-t border-pink-100/80 pt-16 pb-12">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col md:flex-row items-start justify-between gap-10 pb-12 border-b border-pink-100/70">
          {/* Brand Info */}
          <div className="space-y-4 max-w-sm">
            <Link to="/" className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-pink-400 to-purple-400 flex items-center justify-center text-white shadow-sm">
                <Sparkles className="w-4 h-4" />
              </div>
              <span className="font-serif text-xl font-semibold text-gray-900">
                {platformConfig.brand.name}
              </span>
            </Link>

            <p className="text-xs sm:text-sm text-gray-600 font-light leading-relaxed">
              "{platformConfig.brand.tagline}"
            </p>

            <p className="text-xs font-semibold text-pink-700 tracking-wide uppercase">
              {platformConfig.brand.creator}
            </p>
          </div>

          {/* Quick Navigation Links */}
          <div className="grid grid-cols-2 gap-8 text-xs sm:text-sm">
            <div className="space-y-3">
              <p className="font-semibold text-gray-900 tracking-wider uppercase text-[11px]">
                Platform
              </p>
              <ul className="space-y-2 text-gray-600">
                {platformConfig.navigation.map((item) => (
                  <li key={item.label}>
                    <a
                      href={item.href}
                      className="hover:text-pink-600 transition-colors"
                    >
                      {item.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>

            <div className="space-y-3">
              <p className="font-semibold text-gray-900 tracking-wider uppercase text-[11px]">
                Create
              </p>
              <ul className="space-y-2 text-gray-600">
                <li>
                  <Link
                    to="/create"
                    className="hover:text-pink-600 transition-colors font-medium text-pink-700"
                  >
                    Start a Universe →
                  </Link>
                </li>
                <li>
                  <a href="#preview" className="hover:text-pink-600 transition-colors">
                    Preview Sample
                  </a>
                </li>
              </ul>
            </div>
          </div>
        </div>

        {/* Bottom Bar with Backend Health and Attribution */}
        <div className="pt-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-gray-500">
          <div className="flex items-center gap-2">
            <span>© {currentYear} A Little Universe.</span>
            <span>•</span>
            <span className="font-medium text-pink-800">
              {platformConfig.brand.creator}
            </span>
          </div>

          {/* Preserved FastAPI Backend Status */}
          <BackendStatus apiConfig={platformConfig.api} />
        </div>
      </div>
    </footer>
  );
}
