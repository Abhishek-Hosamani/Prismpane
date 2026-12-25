# Prism & Pane — Glass Cleaning Portfolio

Modern single-page site. Hero: a 3D glass skyscraper behind a fogged window that a squeegee wipes clean (visitors can wipe too), with a rope-access cleaning platform. Squeegee page transitions and before/after, GSAP/ScrollTrigger animations, Lenis smooth scroll, fully responsive.

**Stack:** Vite · vanilla HTML/CSS/JS · Three.js · GSAP + ScrollTrigger · Lenis

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # production build in dist/
npm run preview  # serve the build
```

## Structure
| File | Purpose |
|---|---|
| `index.html` | All content & sections (edit copy here) |
| `src/styles/base.css` | Design tokens — colours, fonts, spacing |
| `src/styles/sections.css` | Section layouts & visuals |
| `src/styles/components.css` | Menu, form, slider, FAQ, compare widget |
| `src/styles/animations.css` | Motion states, preloader, dark footer theme |
| `src/styles/pointer-fx.css` | Magnetic buttons + card tilt glare |
| `src/styles/compare.css` | Squeegee before/after |
| `src/js/scene.js` | Hero 3D: tower, cleaning gondola, fog-wipe glass, intro squeegee |
| `src/js/quote-scene.js` | Quote section 3D water droplets |
| `src/js/compare.js` | Squeegee before/after slider |
| `src/js/motion.js` | Smooth scroll, preloader, squeegee page transition, scroll animations |
| `src/js/interactions.js` | Menu, testimonials, pricing, quote form, FAQ |
| `src/js/pointer-fx.js` | Magnetic buttons, card tilt (desktop only) |
| `docs/PROMPTS.md` | The build prompts used for each sub-task |

## Replacing placeholder content
Dummy brand/people/contact details — search & replace:
`Prism`, `Pane`, `prismandpane`, `555`, `Clearwater`, `Lucent Street`, client names (Northwind, Atlas Tower, Lumen, Greenleaf, Vertex, Sunridge) and testimonial names.

- **Project images:** `.project__media--1..5` and `.compare__img--before/--after` are CSS-drawn placeholders in `sections.css`. Swap them for `background-image: url(...)` with real photos.
- **Quote form:** it currently logs to the console only (`src/js/interactions.js`, search `console.info`). Wire it to your backend or a form service.
- **Prices:** edit the `data-once` / `data-sub` attributes on `.plan__amount` in `index.html`.
