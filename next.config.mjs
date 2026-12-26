/** @type {import("next").NextConfig} */
const config = {
  // Keep this project's hand-written collaboration rules intact on dev startup.
  agentRules: false,
  experimental: { agentUpgrade: false },
  devIndicators: false,
  poweredByHeader: false,
};

export default config;
