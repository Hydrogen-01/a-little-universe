import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import HomePage from "./pages/HomePage";
import CreationStudioPage from "./pages/CreationStudioPage";
import BirthdayUniversePage from "./pages/BirthdayUniversePage";

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* Public Homepage */}
        <Route path="/" element={<HomePage />} />

        {/* Creation Studio & Secret Edit View */}
        <Route path="/create" element={<CreationStudioPage />} />

        {/* Dynamic Public Recipient Birthday Universe */}
        <Route path="/birthday/:slug" element={<BirthdayUniversePage />} />

        {/* Fallback Catch-all Route */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
