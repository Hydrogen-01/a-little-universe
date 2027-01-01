import FloatingParticles from "../components/FloatingParticles";
import Navbar from "../components/Navbar";
import HeroSection from "../components/HeroSection";
import MyUniversesDashboard from "../components/MyUniversesDashboard";
import ExperiencePreview from "../components/ExperiencePreview";
import CommunityAndVoiceoverShowcase from "../components/CommunityAndVoiceoverShowcase";
import HowItWorks from "../components/HowItWorks";
import FeaturesGrid from "../components/FeaturesGrid";
import CreatorAttribution from "../components/CreatorAttribution";
import Footer from "../components/Footer";
import { useColorMode } from "../context/ThemeContext";

export default function HomePage() {
  const { isDark } = useColorMode();

  return (
    <div className="alu-platform-shell relative min-h-screen bg-gradient-to-b from-[#fff9fa] via-[#fcf1f5] to-[#f6eefc] text-[#4a2835] overflow-x-hidden selection:bg-pink-200 selection:text-pink-900 dark:selection:bg-purple-500/40 dark:selection:text-white">
      {/* Subtle Floating Stars & Stardust Particles */}
      <FloatingParticles themeId={isDark ? "midnight-starlight" : "celestial-blush"} />

      {/* Navigation Header */}
      <Navbar />

      {/* Section 1: Hero */}
      <main>
        <HeroSection />

        {/* Creator History Dashboard */}
        <MyUniversesDashboard standalone={false} />

        {/* Section 2: Experience Preview */}
        <ExperiencePreview />

        {/* Section 2.5: Letter Voiceover & Community Wishes Showcase */}
        <CommunityAndVoiceoverShowcase />

        {/* Section 3: How It Works */}
        <HowItWorks />

        {/* Section 4: Features */}
        <FeaturesGrid />

        {/* Section 5: Creator Attribution */}
        <CreatorAttribution />
      </main>

      {/* Section 6: Footer */}
      <Footer />
    </div>
  );
}
