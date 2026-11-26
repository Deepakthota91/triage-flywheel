export const messages = {
  brand: {
    name: "triage-flywheel",
    tagline: "Grounded customer support from your agency's own documents",
  },
  nav: {
    howItWorks: "How it works",
    docs: "Docs",
    pricing: "Pricing",
    security: "Security",
    status: "Status",
    login: "Log in",
    getApiKey: "Get your API key",
  },
  dashboardNav: {
    overview: "Overview",
    tickets: "Tickets",
    queue: "Human queue",
    knowledge: "Knowledge base",
    expiry: "Expiry",
    coverage: "Coverage gaps",
    runbooks: "Runbooks",
    settings: "Settings",
    testConsole: "Test console",
  },
  states: {
    loading: "Loading data…",
    errorTitle: "Unable to load this view",
    errorAction: "Retry",
    deniedTitle: "Access not permitted",
    deniedBody:
      "Your current role does not have permission to view or change this section. Contact an agency administrator if you need access.",
  },
  legal: {
    templateBanner: "Template text, requires legal review before launch",
  },
} as const;
