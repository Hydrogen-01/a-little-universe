/**
 * ==============================================================================
 * A LITTLE UNIVERSE — PLATFORM CONFIGURATION & BRANDING
 * ==============================================================================
 *
 * Conceived, Architected & Created by Sudip Saha.
 */

export const platformConfig = {
  brand: {
    name: "A Little Universe",
    tagline: "Every person deserves their own little universe.",
    creator: "Created by Sudip Saha",
    creatorName: "Sudip Saha",
    creatorBio: "Passionate software architect and craftsman building emotionally resonant digital experiences.",
  },

  navigation: [
    { label: "How It Works", href: "#how-it-works" },
    { label: "Experience Preview", href: "#preview" },
    { label: "Features", href: "#features" },
    { label: "Creator", href: "#creator" },
  ],

  stats: [
    { value: "100%", label: "Free & Private" },
    { value: "0", label: "Accounts Required" },
    { value: "∞", label: "Permanent Link" },
    { value: "256-bit", label: "Secret Edit Key" },
  ],

  howItWorksSteps: [
    {
      step: "01",
      title: "Set The Horizon",
      subtitle: "Personalize the Basics",
      description: "Enter your loved one's name, choose their birthday date, and watch a bespoke real-time countdown take shape in an ethereal celestial design.",
      icon: "Sparkles",
    },
    {
      step: "02",
      title: "Craft The Magic",
      subtitle: "Memories & Love Letters",
      description: "Pen an intimate love letter sealed with an interactive wax stamp, curate cherished photo memories, and select soft ambient melodies.",
      icon: "Heart",
    },
    {
      step: "03",
      title: "Share & Revisit Forever",
      subtitle: "Permanent Link & Secret Key",
      description: "Send the permanent public URL to your recipient on their special day. You receive a private, unguessable edit link to update memories anytime.",
      icon: "Share2",
    },
  ],

  features: [
    {
      title: "Zero Account Friction",
      description: "No signups, passwords, or emails. Start designing your surprise instantly in seconds without tedious onboarding barriers.",
      icon: "UserCheck",
      tag: "Instant",
    },
    {
      title: "Permanent Public Universe",
      description: "Each experience receives a unique, unchangeable public address that stays online forever as a timeless digital keepsake.",
      icon: "Globe",
      tag: "Forever",
    },
    {
      title: "Secret Edit Key",
      description: "You receive a cryptographic secret link that grants exclusive administrative control to update messages or photos anytime.",
      icon: "Key",
      tag: "Private",
    },
    {
      title: "Live Birthday Countdown",
      description: "Days, hours, minutes, and seconds tick down in elegant glassmorphic cards, transitioning automatically into celebration at midnight.",
      icon: "Clock",
      tag: "Real-Time",
    },
    {
      title: "Interactive Love Letter Reveal",
      description: "A digital envelope with an unfolding love letter, celebration bursts, and custom ambient chime audio playback.",
      icon: "Mail",
      tag: "Emotional",
    },
    {
      title: "Mobile-First Fluid Craft",
      description: "Pixel-perfect responsiveness designed to look breathtaking on iPhones, Androids, tablets, and desktop displays alike.",
      icon: "Smartphone",
      tag: "Universal",
    },
  ],

  api: {
    baseUrl: (typeof import.meta !== "undefined" && import.meta.env?.VITE_API_BASE_URL) || "http://localhost:8000",
    healthEndpoint: "/api/v1/health",
  },
};

export default platformConfig;
