export default defineNuxtConfig({
  compatibilityDate: '2025-02-15',
  devtools: { enabled: true },
  css: ['~/assets/css/tokens.css', '~/assets/css/main.css'],
  app: {
    baseURL: process.env.PORTFOLIO_DEMO === '1' ? '/demos/book-club-website/' : '/',
    head: {
      title: 'The Bookclub',
      meta: [
        { name: 'viewport', content: 'width=device-width, initial-scale=1' },
        {
          name: 'description',
          content:
            'A mobile-first single-book-club website with a bookmark timeline, book voting, and admin controls.',
        },
      ],
      link: [
        {
          rel: 'preconnect',
          href: 'https://fonts.googleapis.com',
        },
        {
          rel: 'preconnect',
          href: 'https://fonts.gstatic.com',
          crossorigin: '',
        },
        {
          rel: 'preload',
          as: 'style',
          href: 'https://fonts.googleapis.com/css2?family=Darker+Grotesque:wght@400;500;700&family=Playfair+Display:wght@600;700;800&display=swap',
        },
        {
          rel: 'stylesheet',
          href: 'https://fonts.googleapis.com/css2?family=Darker+Grotesque:wght@400;500;700&family=Playfair+Display:wght@600;700;800&display=swap',
          media: 'print',
          onload: "this.media='all'",
        },
      ],
    },
  },
  runtimeConfig: {
    googleBooksApiKey: process.env.GOOGLE_BOOKS_API_KEY || process.env.NUXT_GOOGLE_BOOKS_API_KEY || '',
    databaseUrl: process.env.DATABASE_URL || process.env.NUXT_DATABASE_URL || '',
    sessionSecret: process.env.SESSION_SECRET || process.env.NUXT_SESSION_SECRET || 'dev-secret-change-in-production',
    supabaseUrl: '',
    supabaseServiceRoleKey: '',
    public: {
      siteUrl: 'http://localhost:3000',
      supabaseUrl: '',
      supabaseAnonKey: '',
      portfolioDemo: process.env.PORTFOLIO_DEMO === '1',
    },
  },
  typescript: {
    strict: true,
    typeCheck: false,
  },
});
