// Vercel Routing Middleware: tells search engines that junk spam URLs are "410 Gone".
//
// Google Search Console lists ~114 addresses on growwings.in that were never real
// Grow Wings pages: casino/slot spam that other sites link to, and leftovers from an
// old WordPress site (/test-N/, /feed/, /?p=123, /coronavirus-.../). They already
// returned 404; 410 tells Google they are gone for good, so it drops them faster.
//
// Safety: real pages are never touched. Anything under a real section (/blog/,
// /assets/, /skills-irl/, /crm/, /downloads/) or matching a real page name passes
// straight through. Real pages asked for with a trailing slash (/campus/) are
// redirected to the clean address (/campus).

export const config = {
  // Skip static files (anything with a file extension) and real sections.
  matcher: '/((?!assets/|blog/|skills-irl/|crm/|downloads/|.*\\..*).*)',
};

// Top-level pages that really exist (site/*.html, served without .html).
const REAL_PAGES = new Set([
  'about', 'blog', 'campus', 'case-studies', 'contact', 'corporates', 'guides', 'skills-irl',
]);

// Exact junk slugs from the Search Console "Not found (404)" export, 22 Dec 2026.
const JUNK_SLUGS = new Set([
  "100-percent-free-slots-online-public-casino",
  "1win-official-site-for-sports-betting-and-casino-bonus-up-to",
  "all-of-the-mods-the-thunderstruck-2-1-deposit-risk-of-rain-2-mod-database",
  "analisi-delle-tradizioni-di-gioco-e-l-impatto-socio-culturale-delle-giochi-della-strada-in-italia",
  "avantages-du-methenolone-enanthate-pour-les-athletes-et-les-bodybuilders",
  "avia-masters-fastpaced-crash-game-for-quick-wins",
  "aviator-apk-overview-and-options-for-indian-players",
  "banger-casino-online-in-bangladesh-2026-enjoy-free-play-and-real",
  "bdm-bet-mobile-casino-brzi-pechalbi-v-dvizhenie",
  "bdm-bet-mobile-casino-brzi-pechalbi-v-dvizhenie",
  "best-find-payid-pokies-casino-safe-gameplay-today",
  "best-non-gamstop-casino-sites-uk-casinos-not-on-gamstop-2",
  "best-non-gamstop-casino-sites-uk-casinos-not-on-gamstop-4",
  "best-non-gamstop-casinos-in-the-uk1145",
  "betalice-quickhit-slots-and-rapid-wins-for-the-ont",
  "betify-casino-avis-bonus-exclusif-202612879-2",
  "better-casinos-on-the-internet-the-real-deal-currency-2026",
  "better-pokies-software-on-the-internet-greatest-real-money-slots-apps-2026",
  "boabet-welcome-bonus-vs-other-casinos-2026",
  "bookmakers-hors-arjel-en-france-inscription3572-2",
  "can-you-buy-ozempic-in-mexico-a-comprehensive-2",
  "caxino-suomi-expert-guide-and-review",
  "chicken-road-online-casino-slot-offering-endless-chicken-road",
  "chicken-road-quickplay-crash-game-for-rapid-wins-2",
  "chicken-solutions",
  "claim-pistolo-casino-welcome-bonus-free-spins-deposit-match",
  "cluck-cash-in-test-your-luck-on-the-chicken-road-demo-and-risk",
  "comfyflex-je-elektriciteit-en-gas-aan-een-variabel-tarief",
  "coronavirus-disease-2019-2",
  "coronavirus-disease-2019-6",
  "cricket-road-online-game-review-bonuses-mobile-play-fast-withdrawals-for-bangladeshi-players",
  "crowngold-casino-canada-2024-starter-guide-for-newcomers",
  "crownplay-no-deposit-bonus-account-verification-guide-for-australian-players",
  "cryptothrills-opinion-a-deep-dive-on-the-bitcoin-gambling-establishment",
  "customer-support-services-at-rainbet-for-fast-help-and-clear-answers",
  "da-vinci-expensive-diamonds-twin-enjoy",
  "die-auswirkungen-von-erythropoietin-auf-die-nahrstoffaufnahme",
  "die-evolution-der-online-glucksspielindustrie-innovationen-sicherheit-und-verantwortung",
  "die-zukunft-des-digitalen-glucksspiels-mobile-innovationen-und-die-rolle-von-apps",
  "enjoy-aero-bet-registration-today-and-victory-quickly",
  "evolution-in-slot-design-balancingclassic-symbols-modern-features",
  "explore-the-most-popular-slot-games-you-can-enjoy-on-vegastars",
  "eyes-to-luca-dunkley-1-kaution-mesmerise-shrub-gold-cremelidschatten",
  "f1-being-qualified-efficiency-mexico-town-huge-prix",
  "feathers-fast-cars-fortunes-download-chicken-road-test-your",
  "fifty-dragons-position-opinion-play-totally-bonus-deposit-200-free-spin-features",
  "finest-cricket-gaming-sites-inside-the-asia-where-you-can-wager-on-the-internet-and-to-your-live-fits-february-2026",
  "fraga-kazino-oyun-eidi-hans-oyunlar-mvcuddur2005",
  "framtidens-digitala-verktyg-for-plantbaserade-produktutveckling",
  "from-the-playing-local-aerobet-casino",
  "frumzi-casino-fastpaced-gaming-for-quick-wins",
  "gambling-enterprise-one-hundred-no-deposit-added-bonus-rules",
  "gizbo-casino-quick-wins-and-rapid-action-for-mobil",
  "greatest-web-based-casinos-australian-continent-best-aussie-a-casino-unique-sign-up-bonus-real-income-web-sites-2026",
  "hjertestoppende-spaending-ga-efter-gevinsten-pa-chicken-road-og",
  "ibet-kirjaudu-taydellinen-opas-online-rulettiin",
  "ice-fishing-casino-game-with-live-dealer-by-evolution",
  "il-boldenone-un-approccio-sostenibile-allaumento-della-massa-muscolare",
  "immersive-fishing-frenzy-big-bass-splash-online-sl",
  "kokemuksia-expert-guide-for-online-roulette-players",
  "kumar-siteleri-trkiye-en-yi-mobil-uygulamalar-olan-online-kumar",
  "les-impact-des-recompenses-sur-l-experience-de-jeu-chez-spinsy-casino",
  "lex-casino-quick-wins-for-the-modern-player",
  "mahti-kasino-bonuskoodi-pelaa-ja-voita-huippukasinoilla",
  "maltan-pelilisenssi-kaikenkattava-opas",
  "mastering-gridiron-strategy-in-the-digital-age-insights-from-modern-management-techniques",
  "metalliceskii-okean-zovet-vyigryvai-do-x500-000-v",
  "miami-bar-casino-recommendations-comprehend-customer-care-analysis-out-of-miamiclubcasino-i-am",
  "mostbet-az-bukmeker-ve-kazino-mostbet-giri-rsmi-sayt10882-2",
  "motogp-2021-aragon-gp-overall-performance-motogp-competition-overall-performance",
  "mystery-joker-wicked-riches-online-spilleautomat-bred-spilleautomater-joik-her-gratis-uten-gave-i-dette-oyeblikk",
  "najlepsze-kasyna-online-w-polsce-w-20263833",
  "newlucky-casino-highintensity-slots-live-action-an",
  "nitro-casino-kirjautuminen-asiantuntijan-opas",
  "nz-online-casino-how-to-choose-the-best-online-casino-in-new",
  "oficialnyi-sait-pinco-casino5259",
  "oficialnyi-sait-vavada-casino-20264220",
  "onlain-2026-dlia-novickov-i-profi-rekomendacii-ekspertov1843",
  "onlain-2026-dlia-novickov-i-profi-rekomendacii-ekspertov2147-3",
  "peptide-bpc-157-schema-posologico-e-informazioni-utili",
  "play-greatest-harbors-incentives-aerobet-large-victories",
  "play-sun-moon-slot-real-money-the-position-free-of-charge",
  "plinko-casino-game-the-ultimate-ball-drop-experien",
  "polucai-bonus-100-250-besplatnyx-vrashhenii598-2",
  "pope-francis-claims-hes-got-significant-bronchial-issues",
  "pronostico-francia-vs-argentina",
  "rainbet-casino-game-selection-guide-for-australian-players",
  "recenzja-kasyna-vavada-i-gier-w-2026-roku",
  "rizk-casino-quick-spin-wins-and-highintensity-game",
  "scommesse-digitali-del-giorno",
  "slots-freispiele-bei-anmeldung-in-osterreich-2026",
  "spacexy-barulho-aparelhamento",
  "spins-online-echtgeld-bonus-in-osterreich-2026",
  "ten-greatest-on-line-pokies-in-5-dragons-1-deposit-australia-video-game-quick-commission-gambling-enterprises-and-resources",
  "test-118",
  "test-39",
  "tetris-aztec-appreciate",
  "the-brand-new-pokies-on-the-web-remark-feel-ar-real-time-investors-quick-earnings",
  "the-dog-house-megaways-a-high-volatility-slot-for",
  "the-exciting-world-of-online-casinos-opportunities-and-insights",
  "the-main-gambling-enterprise-at-emperors-royal-5",
  "the-rise-of-no-wagering-gambling-establishments-enjoy-gambling-without-constraints",
  "the-ultimate-guide-for-experienced-casino-players",
  "understanding-the-modern-landscape-of-uk-online-slot-machines-evolution-legitimacy-and-industry-insights-2",
  "vavada-online-kazino-latvij-spltju-atsauksmes-un-pieredze1034-2",
  "vinci-spin-the-fasttrack-slot-gaming-hub-for-quick",
  "voiko-paypalin-avulla-tehda-talletuksen-elektronisessa-kasinossa",
  "wunderino-spielsaal-spielen-die-leser-top-spiele-unter-einsatz-von-grosen-boni",
  "онлайн-казино-как-выбрать-надежную-пл-8",
]);

// Patterns that catch new junk of the same kinds without a list update.
const JUNK_PATTERNS = [
  /(^|\/)feed$/,                 // WordPress RSS feeds: /feed/, /some-post/feed/
  /^test-\d+$/,                  // old WordPress test posts
  /^coronavirus-disease-2019/,   // old WordPress posts
  /^events$/,                    // old site section
  /casino|kasino|kazino|казино|gamstop|gambling|pokies|slots?-|-slots?($|-)|roulette|jackpot|freispiele|spilleautomat|bookmaker|betting|chicken-road|aviator|mostbet|vavada|1win|no-deposit|free-spins/,
];

const gone = () =>
  new Response('410 Gone: this page does not exist on growwings.in.', {
    status: 410,
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'x-robots-tag': 'noindex',
      'cache-control': 'public, max-age=86400',
    },
  });

export default function middleware(request) {
  const url = new URL(request.url);
  let slug;
  try {
    slug = decodeURIComponent(url.pathname).toLowerCase().replace(/^\/+|\/+$/g, '');
  } catch {
    return; // malformed escape: leave it to the normal 404
  }

  // Home page: only the old WordPress ?p=123 / ?page_id=123 links are junk.
  if (slug === '') {
    if (url.searchParams.has('p') || url.searchParams.has('page_id')) return gone();
    return;
  }

  // Real page: fix a trailing slash, otherwise serve as normal.
  if (REAL_PAGES.has(slug)) {
    if (url.pathname.endsWith('/')) {
      url.pathname = '/' + slug;
      return Response.redirect(url.toString(), 308);
    }
    return;
  }

  if (JUNK_SLUGS.has(slug) || JUNK_PATTERNS.some((re) => re.test(slug))) return gone();
  // Anything else: normal behaviour (404 if it does not exist).
}
