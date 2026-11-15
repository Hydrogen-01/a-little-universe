/**
 * ==============================================================================
 * BIRTHDAY SURPRISE — APPLICATION CONFIGURATION
 * ==============================================================================
 * 
 * IMPORTANT: These are temporary configuration values for Milestone 1.
 * You can customize the recipient name, birthday date, romantic messages, and
 * backend URL directly here without touching component code.
 */

export const birthdayConfig = {
  // Recipient details (Configurable)
  recipient: {
    name: "Sophia",
    nickname: "My Love",
    title: "The Queen of My Heart",
  },

  // Target Birthday Date & Time (ISO 8601 string)
  // Format: "YYYY-MM-DDTHH:mm:ss"
  // For demonstration, set to an upcoming date in November 2026
  targetDate: "2026-11-20T00:00:00",

  // Romantic branding & messaging
  branding: {
    badgeText: "A Special Universe Just For You ✨",
    heroGreeting: "Happy Birthday,",
    heroSubheading:
      "Every single moment leading up to this day is a celebration of your radiant soul, boundless grace, and the pure magic you bring into my world.",
    quote: "“In all the world, there is no heart for me like yours. In all the world, there is no love for you like mine.”",
    quoteAuthor: "Maya Angelou",
  },

  // Interactive Surprise Modal content
  surpriseModal: {
    tagline: "A Love Letter For Your Special Day",
    heading: "To My Dearest Sophia 💌",
    letterParagraphs: [
      "As we count down each passing second to your birthday, I find myself thinking about how deeply grateful I am to have you by my side.",
      "You make ordinary days feel extraordinary, and every memory with you is carved into my heart like starlight.",
      "This website is just the opening chapter of your birthday surprise. In the next milestones, our secret photo moments, love notes, and intimate surprises will unlock!",
    ],
    signoff: "Forever captivated by you,",
    senderSignature: "With all my love & devotion ❤️",
    teaserNote: "P.S. Keep an eye on the countdown — a magical reveal awaits when midnight strikes!",
  },

  // Backend API configuration
  api: {
    baseUrl: "http://localhost:8000",
    healthEndpoint: "/api/v1/health",
  },
};

export default birthdayConfig;
