import FloatingParticles from "../components/FloatingParticles";
import Navbar from "../components/Navbar";
import Footer from "../components/Footer";
import MyUniversesDashboard from "../components/MyUniversesDashboard";

export default function DashboardPage() {
  return (
    <div className="relative min-h-screen bg-gradient-to-b from-[#fff9fa] via-[#fcf1f5] to-[#f6eefc] text-[#4a2835] overflow-x-hidden flex flex-col justify-between selection:bg-pink-200 selection:text-pink-900">
      <FloatingParticles />

      {/* Navigation Header */}
      <Navbar />

      {/* Main Content */}
      <main className="relative z-10 flex-1 w-full">
        <MyUniversesDashboard standalone={true} />
      </main>

      {/* Footer */}
      <Footer />
    </div>
  );
}
