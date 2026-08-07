import { pwa } from "./configs/pwa";
import { i18n } from "./configs/i18n";

// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  srcDir: "src/",

  devServer: {
    port: 8080,
    host: "0.0.0.0"
  },

  modules: [
    "@vueuse/nuxt",
    "@unocss/nuxt",
    "@pinia/nuxt",
    "@nuxtjs/i18n",
    "@nuxtjs/color-mode",
    "@vite-pwa/nuxt",
    "nuxt-simple-sitemap",
    "radix-vue/nuxt",
    "shadcn-nuxt"
  ],

  css: [
    "@unocss/reset/tailwind.css",
    "katex/dist/katex.min.css",
    "~/assets/css/index.css"
  ],

  i18n,

  shadcn: {
    prefix: "Ui",
    componentDir: "./src/components/ui"
  },

  runtimeConfig: {
    public: {
      googleFontsKey: "",
      // Both public by design: the anon key's only claim is `role: anon`, and row
      // level security is the entire access boundary. Leave empty to run fully
      // local, with no accounts and no cloud sync.
      supabaseUrl: "",
      supabaseAnonKey: ""
    }
  },

  nitro: {
    // Force the plain static preset. Without this, Nitro auto-detects it's
    // running on Netlify (via the platform's own NETLIFY=true build env var) and
    // silently swaps in the Netlify-specific preset instead — which writes its
    // output somewhere other than `.output/public` even though this is `nuxt
    // generate`. That mismatch is what made `netlify.toml`'s `publish` path not
    // exist, and it only ever reproduced on Netlify's own build image, never in
    // a plain local build (which has no NETLIFY env var to trigger detection).
    preset: "static",
    prerender: {
      // Nothing links to this page, so the crawler won't find it on its own. It
      // must exist as static HTML for the OAuth/magic-link redirect to land on.
      routes: ["/auth/callback"]
    }
  },

  colorMode: {
    classSuffix: ""
  },

  app: {
    head: {
      viewport: "width=device-width,initial-scale=1",
      link: [
        { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
        { rel: "mask-icon", href: "/safari-pinned-tab.svg", color: "#222" }
      ],
      meta: [
        { name: "viewport", content: "width=device-width, initial-scale=1" },
        { name: "application-name", content: "Oh My CV!" },
        { name: "apple-mobile-web-app-title", content: "Oh My CV!" },
        { name: "msapplication-TileColor", content: "#fff" },
        { property: "og:url", content: "https://ohmycv.app" },
        { property: "og:type", content: "website" }
      ]
    }
  },

  site: {
    url: "https://ohmycv.app"
  },

  pwa
});
