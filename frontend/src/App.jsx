import { lazy, Suspense } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { Loader2, Sparkles } from "lucide-react";
import { ThemeProvider } from "./context/ThemeContext";

// Code-split route components for optimized chunk loading
const HomePage = lazy(() => import("./pages/HomePage"));
const CreationStudioPage = lazy(() => import("./pages/CreationStudioPage"));
const BirthdayUniversePage = lazy(() => import("./pages/BirthdayUniversePage"));
const DashboardPage = lazy(() => import("./pages/DashboardPage"));

function PageSkeleton() {
  return (
    <div className="min-h-screen bg-gradient-to-b from-[#fff9fa] via-[#fcf1f5] to-[#f6eefc] dark:from-[#0d0917] dark:via-[#150f26] dark:to-[#110b1f] flex flex-col items-center justify-center p-4">
      <div className="flex flex-col items-center gap-4">
        <div className="w-12 h-12 rounded-full bg-gradient-to-tr from-pink-400 via-rose-400 to-purple-400 flex items-center justify-center shadow-lg shadow-pink-300/40 animate-pulse">
          <Sparkles className="w-6 h-6 text-white" />
        </div>
        <div className="flex items-center gap-2 text-pink-700/80 dark:text-purple-200 text-sm font-medium">
          <Loader2 className="w-4 h-4 animate-spin text-pink-500" />
          <span>Entering the universe...</span>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <BrowserRouter>
        <Suspense fallback={<PageSkeleton />}>
          <Routes>
            {/* Public Homepage */}
            <Route path="/" element={<HomePage />} />

            {/* Dedicated Creator Dashboard */}
            <Route path="/dashboard" element={<DashboardPage />} />

            {/* Creation Studio & Secret Edit View */}
            <Route path="/create" element={<CreationStudioPage />} />

            {/* Dynamic Public Recipient Birthday Universe */}
            <Route path="/birthday/:slug" element={<BirthdayUniversePage />} />

            {/* Fallback Catch-all Route */}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </ThemeProvider>
  );
}
