# Etí design v4

Status: the source of truth for how Etí looks, moves and feels, from round 4 (December 2026). It replaces
docs/design-v3.md (Console), which Daniel judged not good enough. v3 stays in the repo as history. The
pictures that matter are the contact sheets in docs/design/v6/contact-sheets, made from the real
screens by `npm run test:visual`.

What did not change: the screens, the flows and every control listed in docs/design/v4/inventory.md.
The "Do this now" answer, checking, "That helped", the full-screen feedback alarm, "What Etí hears", the
venue and setup switcher, and Dark, Light and Match the phone all work as before. This round replaces
the look, not the product.

## 1. Daniel's three tests, in order

1. Easy to understand at a glance, for a nervous volunteer, in a dim church.
2. Beautiful.
3. Works every time: nothing stutters, flickers or breaks.

Banned: the AI-made or templated look (stock blues, decorative gradients, glass everywhere, cards
inside cards, generic icon sets, emoji), and the streaming or media look (album-art grids, carousels,
"for you" feeds, now-playing bars).

## 2. How the leaders decide, and what Etí takes

Nothing below is copied: no layout, colour value, typeface or artwork. Each source taught a way of
deciding, and the decision is what Etí uses.

- **Sonos, brand refresh.** Sonos replaced Helvetica Neue with Aktiv Grotesk because it was "more
  contemporary and ownable", rejected a single permanent brand colour in favour of a rotating
  palette, simplified its language "without music metaphors", and treats illustration as "a
  utilitarian thing" ([Sonos, Brand design refresh](https://www.sonos.com/en-us/blog/sonos-brand-design-refresh)).
  Taken: a typeface Etí can own instead of the default grotesque, plain words over audio jargon, and
  no picture that is only decoration.
- **Dolby, brand design.** Dolby set its system in one humanist geometric face for "sophisticated
  simplicity and humanistic geometry" and wrote "functional design rules" so the brand could be
  "experiential, human, and emotive" without losing order; the vivid mesh gradients are for marketing
  moments, "like mood lighting", not for product chrome
  ([Dolby brand design](https://www.dolby.com/behind-login/mock-pages/dolby-brand-design)). The system
  is a "common vocabulary" with "guided flexibility for discrete solutions"
  ([IDSA on the Dolby brand design system](https://www.idsa.org/?p=11850)).
  Taken: one family of type, written rules that every screen obeys, and no mood-lighting gradients
  inside the product.
- **DTS Sound Unbound.** The home of the app is the two things it does, each opening a page that says
  what it does in a line, and "Explore Spatial Sound" lets you move a dot and hear the effect
  ([DTS Sound Unbound FAQ](https://dts.com/sound-unbound/faq)). Taken: Home leads with the one thing
  to do now; anything explained is explained by doing.
- **Android Automotive, colour for a driver.** Build "from black": greys carry elevation, one accent is
  used sparingly, colour appears only when it adds meaning, white text at night is held back (96%
  opacity, with 88, 72 and 56 percent for lesser text) so it does not glare, and contrast stays at or
  above 4.5:1 ([Android for Cars, Colour](https://developers.google.com/cars/design/automotive-os/design-system/color?hl=en)).
  A volunteer at a mixer in a dim church is closer to a driver than to a reader: eyes on something
  else, glancing down. Taken: the dark theme is built from warm near-black, the text is bone rather than
  pure white, and colour is reserved for meaning.
- **Apple, Dark Mode.** Base and elevated backgrounds (dimmer surfaces recede, brighter ones come
  forward), contrast of at least 4.5:1 and 7:1 for small text where possible, and dark colours chosen
  for the dark, not inverted ([Human Interface Guidelines, Dark Mode](https://developer.apple.com/design/human-interface-guidelines/dark-mode)).
  Taken: elevation by lighter surfaces, not by shadows, in the dark theme; each theme's colours are
  chosen on their own.
- **Halation.** Light text on black can blur for people with astigmatism, which is common, and "total
  contrast" can be hard to read ([BOIA, Dark mode and readability](https://www.boia.org/blog/dark-mode-can-improve-text-readability-but-not-for-everyone)).
  Taken: no pure white on pure black; the headline is bone on graphite at about 14:1, not 21:1.
- **Teenage Engineering.** "I set up restrictions when I design"; colours carry the same fixed
  meaning across every product ("If it's orange or red, it means recording") and colour is paired with
  shape so muscle memory forms ([SFMOMA interview with Jesper Kouthoofd](https://www.sfmoma.org/read/stay-curious-stay-naive-an-interview-with-teenage-engineering-jesper-kouthoofd/)).
  Taken: three meanings, never more (good, watch, act now), each always with a word and a shape.

## 3. Three directions

Rendered on Home, Live with a fix, Live with feedback and the report, in both themes, at 412 px, from
docs/design/v6/directions/index.html (pictures in docs/design/v6/directions/pictures).

(Filled in below once judged.)
