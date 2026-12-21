# DESIGN_CHANGES

Changes made only to the visual layer (the page background). Newest first.
Restore point: git tag `design-before-background` (commit 304a439, before any design change).

## 2026-12-21 (101): Line logo: four balls of the same size, each whole and with its classic pattern (owner: „liniile să fie clare, egale și să se diferențieze mingile una de alta, să aibă fiecare aceeași proporție”)

- Before, the balls had the avatar's sizes and perspective (the volleyball a 49 × 93 ellipse, the basketball r 69, the football r 59), lay one behind another and were cut by the S, so their lines ran into each other. Now all four are circles of r 34, none behind another, each a whole ball with one outline and its seams 2.3 wide, with the same gap everywhere.
- Each ball shows its classic face-on pattern, so they read apart at a glance: football with a pentagon to the front, basketball as a cross with two side seams (drawn flat, `B_TURN` 25°), volleyball with three panels meeting in the middle (a cube corner to the front), tennis ball with its two opposite seams.
- Places searched so each ball shows as much as possible beside the S and inside the rim: football top left (-49.2,-28.5), basketball in the S's upper bowl (40.6,-49.1), volleyball bottom left (-58.6,44.9), tennis ball in the S's lower bowl (10.9,19.9). The S, the rim and the disc are unchanged.
- The traced lines of (100) (`avatar-lines.json`) are no longer used. Worst margin 0.000; symbol 6.7 → 7.7 KiB; the generated pages were regenerated.

## 2026-12-21 (100): Line logo: volleyball and tennis seams traced from the avatar (owner: „se văd foarte urât, mai încearcă”)

- (99) still drew both from a sphere pattern, which did not match what the avatar shows. Now, in white lines only, their seams are the avatar's own lines: the borders between the volleyball's blue, yellow and white bands (traced from `assets/imagini/avatar2.png`), and the centre of the tennis ball's white seam. Stored in `avatar-lines.json` next to `mklogo-emblem.py`, in logo units; clipped with the same gaps as every other line.
- The tennis ball is back to the avatar's rotation; `T_SEAM` and `T_ROT_LINES` from (99) are gone. Volleyball stripes still run to the rim where no outline is drawn.
- Worst margin 0.000; symbol 6.7 KiB; the generated pages were regenerated. `COLOURS = True` unchanged.

## 2026-12-21 (99): Line logo: volleyball stripes reach the rim, tennis seam drawn as a band with its U-turn (owner: „mingea de tenis și cea de volei nu arată chiar bine”)

- Volleyball: where its outline is not drawn (it would lie on the rim, at the left and bottom, as in the avatar), the stripes stopped short at that invisible edge and read as loose lines. Now a seam keeps its gap only from outline pieces that are drawn (`SHOWN`), so the stripes run on to the rim. Same for every ball.
- Tennis: the seam is drawn as a band, its two edges (`T_SEAM` .06), like the avatar's white seam. In white lines only, the ball is turned (`T_ROT_LINES` = rot(154.5, 118.1, 123.2)) so the seam shows its U-turn in the open corner at the bottom right; the avatar's rotation put it along the rim, where it read as a stray line. Chosen by eye from a search (seam away from the S and the rim, both band edges whole). `COLOURS = True` keeps the avatar's rotation.
- Worst margin 0.000; symbol 6.4 → 6.9 KiB; the generated pages were regenerated.

## 2026-12-21 (98): The rings along the thread light when the line reaches them, not before (owner: „bulina să se coloreze doar când ajung efectiv cu linia acolo”)

- Before: a ring lit as soon as it scrolled above 60% (phone) or 72% (wide screen) of the window, which was often earlier than the drawn tip got to it. Now `js/home-thread.js` (v=6) finds each ring's place along the path once per layout (the path runs through every ring's centre) and lights it when the drawn length passes that place.
- Reduced motion unchanged: the whole line drawn and every ring lit. At the bottom of the page every ring is lit, as before.
- `home-thread-browser.test.cjs` checks it at all 5 sizes: at each step of a scroll down, every ring is lit exactly when the drawn length is past it.

## 2026-12-21 (97): Line logo in white lines only, the avatar's sketch (owner: „scoate culorile, ia doar schița de la avatar și las-o în linii albe”)

- Same geometry as (96) (S and balls fitted to the avatar). `COLOURS = False` in `mklogo-emblem.py`: no ball fills, shades, highlights or masks; every ball outline and every seam (football pentagon edges, basketball and tennis seams, volleyball strips) is drawn in the logo ink, 2.3 wide, with the same clear gap at every crossing. The dark disc, the S and the rim are unchanged.
- Outline slivers shorter than 18 units (a ball peeking out between two others) are left out: without colour they read as stray dashes (one of the football between the S and the volleyball, one of the basketball at the top).
- Symbol 22.4 → 6.4 KiB. Worst margin 0.000. `COLOURS = True` brings back (96).

## 2026-12-20 (96): Line logo redrawn one to one with the avatar, in the same style (owner: „fă-l 1 la 1 cu avatarul, dar în stilul acesta care e acum”)

- Geometry taken from the avatar (`assets/imagini/spotivity-256.webp`, the same picture as `avatar2.png`); style unchanged (clean shaded ball colours, `PAL`, thin S, one clear gap everywhere).
- S: the centre line of the avatar's white S (traced on a 1000 px copy, smoothed, 31 points in `S_AVATAR`), through the same thread ends (-4,-94.9) and (-12,94.2). Width profile = the avatar's, scaled to the thin ribbon (half width 1.25 → about 4.6).
- Balls fitted to the avatar: the pattern on the avatar's lines and the disc over the ball's area. Football: ellipse 53.6 × 64.8 at 28° (the avatar draws it in perspective), centre (-49,-33.5), pentagons on the avatar's (IoU 0.68). Volleyball: ellipse 49.5 × 93.4 at 55.4°, centre (-50.5,57.7), fitted to its visible outline (0.7 mean error); each strip takes the avatar's colour (`V_COLOURS`, 87 % of the pixels agree). Basketball: circle (33.1,-27.1) r 68.9, turned so the seams are the avatar's (the arc at the top and the two arcs on the right). Tennis: circle (37.9,60.8) r 60.4, seam on the avatar's.
- Stacking as in the avatar: S, volleyball, football, tennis, basketball. The tennis ball shows on both sides of the S (on the left as the green band between the volleyball and the S), new `side` 0.
- `Ball` gained optional ellipses (`ell`, `sdist`, `svg`, gradients via `gradientTransform`). Worst margin 0.000; symbol 22.4 KiB; the generated pages were regenerated. The 15.12 generator is in git history (commit 6d572de).

## 2026-12-15 (95): Line logo: football pentagons with clean corners (owner: „mai fă la minge”)

- The pentagons showed stepped corners: a seam (2.3 wide, same dark colour) ran along only some of their edges, so those edges looked half a line wider than the others. Each pentagon now has an outline in its own colour, as wide as a seam (`stroke-width` LINE, round joins), so every edge is the same and the corners are clean.
- Nothing else changed. Worst margin 0.000; symbol 21.8 KiB; the 85 generated pages were regenerated.

## 2026-12-15 (94): Line logo: tennis seam inside the ball, no stray outline tick, lighter volleyball shade (owner: „mai încearcă”)

- Tennis rotation rot(0,-60,135) → rot(20,-30,150): the curved seam now runs through the ball, the classic tennis look, instead of one arc along its edge.
- Football centre (-43,-24) r 65 → (-46,-21) r 66: its outline no longer peeks out as a short white tick between the volleyball and the rim at the left.
- Shade opacity per ball (`PAL['shade_op']`): volleyball .34 (was .52), so the gold strip stays gold; football and basketball .52, tennis .5.
- Worst margin 0.000; symbol 21.7 KiB; the 85 generated pages were regenerated.

## 2026-12-15 (93): Line logo: smaller football, shade in each ball's own deep colour (owner: „fă puțin mai mică mingea de fotbal”)

- Football radius 74.3 → 65, centre (-33.6,-22.9) → (-43,-24), rotation rot(10,0,0) → rot(24,-20,8): a white hexagon faces the viewer with smaller pentagons around it, the classic football look, instead of one large central pentagon.
- Volleyball unchanged (-20,77, r 74.3); it covers the space the football left. Shares of the disc: F 24.7%, V 27.1%, B 22.6%, T 18.3%, gaps 0.9%.
- Ball shade no longer black: each ball darkens towards its own deep colour (`PAL['shade_ink']`), so the volleyball's gold strip no longer turns olive. Opacity .52 at the far edge.
- Worst margin 0.000; symbol 21.6 KiB; the 85 generated pages were regenerated.

## 2026-12-15 (92): Line logo: clean ball colours, seams in each ball's own colour, a soft sheen (owner: „încearcă să faci mai frumos”)

- Balls nearly opaque, in clean colours as in the colour icon: football ivory `#eef2ec` with deep teal pentagons `#123430`; basketball orange `#dc7a32`; tennis lime `#c6da4c`; volleyball strips blue `#2e6cbf`, gold `#e8be55`, ivory. All in one `PAL` table in `mklogo-emblem.py`.
- Seams drawn with their ball, under its shade: dark on football (`#123430`) and basketball (`#3a1c0b`), blue-grey on volleyball (`#1f3d66`), light on tennis (`#f6faeb`). Outlines between balls and the rim stay in the logo ink.
- Shade lighter (to .38) plus a small white sheen at each ball's top left (`kGloss*`, .16).
- Placement, sizes, S, line width and gaps unchanged. Worst margin 0.000; symbol 21.3 KiB; the 85 generated pages were regenerated.

## 2026-12-15 (91): Line logo: balls with volume, a white football, clearer basketball and tennis seams (owner: „mai încearcă”)

- Each ball gets a soft radial shade (`kShadeF/B/V/T`): clear in its lit top-left part, up to 42 % darker toward its far edge, so it reads as a sphere and stands apart from its neighbour.
- Football like a real ball: light panels (ink at .30) with dark pentagons (`#071c19`, .88) instead of a dark ball with light patches.
- Basketball turned (`rot(15, 45, -30)`) so its two great-circle seams cross in view; tennis turned (`rot(0, -60, 135)`) so its seam runs through the middle of the visible part, along the S, as in the icon.
- Placement, sizes, S, lines and gaps unchanged. Worst margin 0.000; symbol 19.9 KiB; the 85 generated pages were regenerated.

## 2026-12-15 (90): Line logo: balanced ball proportions (owner: „nu e rea ideea, dar mai ai de lucrat la proporțiile mingilor”)

- Measured before: volleyball 34 % of the disc, basketball 24 %, football 16 %, tennis 11 %, 9 % empty (between the S and the balls).
- A search over the four centres and radii (rotations kept) balanced them: football 26 %, basketball 23 %, volleyball 27 %, tennis 18 %, empty 0.1 %; football, basketball and volleyball share one size (radius 74), the tennis ball is a little smaller (65), as in the icon. Football (-33.6,-22.9), basketball (33.3,-41.1), volleyball (-19.9,77.8), tennis (43,45.3); the football turned so a whole pentagon with its five spokes faces the viewer.
- S, colours, lines and gaps unchanged. Worst margin 0.000; symbol 18.4 KiB; the 85 generated pages were regenerated.

## 2026-12-15 (89): Line logo: thinner S, each ball in its own colour (owner: „e oribil, S-ul mai subțire și mingile nu se diferențiază deloc”)

- S ribbon thinner: 9.1 wide in the middle (was 18.5), still 2.5 at both ends where the thread meets it.
- Each ball is tinted as in the colour icon, muted for the dark disc: basketball orange `#d9772f` (.72), tennis lime `#c3d94a` (.62), volleyball strips blue `#2f6fb8` / yellow `#e2b93b` (.82) / white (.5), football dark with light pentagons. Each colour is masked to its ball (`kMF`, `kMB`, `kMV`, `kMT`): its own disc, its side of the S, behind nothing in front of it, a dark gap along the S, inside the rim (`kRim`). Patches that turn away end exactly on the ball's outline.
- Basketball slightly larger (radius 55) so it reaches the S. The S outline and the two side polygons are defined once (`kS`, `kSideL`, `kSideR`) and reused. Symbol 19.3 KiB; worst margin 0.000; the 85 generated pages were regenerated.

## 2026-12-15 (88): Line logo redrawn as an emblem: a solid S ribbon and four real balls (owner: „nu e bine deloc, activează extensia de frontend și fă-mi perfect”)

- Made with the frontend-design skill. New generator: `Predare design Firul Spotivity\cod\generator-logo\mklogo-emblem.py` (the old `mklogo-avatar.py` is kept). The traced lines are gone; everything is geometry.
- **The S is the one bold element:** a solid ribbon in the logo ink, 18.5 wide in the middle and tapering to 2.5 at both ends (the thread's width), as the white S of the icon. Its centre line is a round top bend, a straight diagonal and a round bottom bend; the ends stay (-4,-94.9) and (-12,94.2), so `js/home-thread.js` still meets them.
- **Each ball is a sphere** (centre, radius, rotation) in orthographic view, with its classic pattern: football = truncated icosahedron, the whole pentagon filled; basketball = two great circles and two side seams (the oval seam crossed by a horizontal one); volleyball = 18 strips (cube faces, three strips each); tennis = the tennis-ball seam. Placement as in the icon: football and volleyball left of the S, basketball and tennis right of it; the volleyball in front of the football, the tennis ball in front of the basketball, the S in front of everything.
- One line (2.3) and one gap (2.6) everywhere: a line that passes under the S, a ball in front or the rim stops at that gap with a round cap. A ball hides only what is on its own side of the S. Pieces shorter than 9 and floating groups shorter than 16 are dropped. Self-check: worst margin 0.000.
- Symbol 9.5 KiB (ids: `kDisc`, `kFootM`); the 85 generated pages were regenerated.

## 2026-12-15 (87): Line logo: cleaner S, football hexagons out to the rim, tennis seam off the contour (owner: „S-ul e urât, fă-l curbat dar cu linie mai dreaptă; la fotbal fă dinspre margine spre exterior hexagoanele; la tenis ai intrat tare în contur”)

- The S is no longer a curve through eight traced points (it wobbled). It is three tangent-continuous pieces: a round top bend, a straight diagonal spine (from about (-12,-46) to (26,3)) and a round bottom bend. Same ends, (-4,-94.9) and (-12,94.2), so the thread in `js/home-thread.js` still meets them.
- Football: azimuthal equidistant view (distance on the ball = distance on the logo, out to 2.3 rad) instead of the front half only, so the panels keep their size and whole hexagons run from the middle pentagon out past the rim. The fitted rotation is kept; the ball is drawn smaller (radius 52, was 71.4) and 12 units to the left, so the middle pentagon sits whole beside the S. Pentagons whose centre is in the football area are faintly filled (clipped to the area).
- Tennis: the seam was redrawn well inside the ball (13 units from the rim at its deepest, was about 5), so it no longer reads as part of the contour.
- Same clearance rules, worst margin 0.000. Symbol 7.1 KiB; the 85 generated pages were regenerated.

## 2026-12-15 (86): Football in the line logo redrawn as a real ball (owner: „la mingea de fotbal nu a ieșit destul de bine”)

- The football's hand-read straight edges from (85) are replaced by a true truncated icosahedron. `Predare design Firul Spotivity\cod\generator-logo\fit-fotbal.js` fits its centre, size and rotation to the dark patches of the icon (Nelder-Mead, 400 random starts, rms 5.5 logo units) while the ball still covers the whole football area; `mklogo-avatar.py` reads the fit from `fotbal-fit.json` and projects every pentagon edge and hexagon seam with the same sphere projection as before (front half only, so panels narrow toward the rim).
- Same clearance rules as (85): every line is cut by bisection at a fixed gap from the S, the rim and the volleyball outline; worst margin 0.000. Pieces left floating near the rim (connected groups under 25 units) are dropped, and only the pentagon that sits whole in the football area is faintly filled, clipped to the area.
- S, basketball, volleyball and tennis unchanged, so the thread anchors in `js/home-thread.js` still hold. Symbol 7.9 KiB; the 85 generated pages were regenerated.

## 2026-12-15 (85): Line logo drawn after the brand icon, as a sketch (owner: „fă liniile de la mingi exact cum e în avatar, doar ca sketch”)

- `<symbol id="sLogoS">` (hero and footer, both `<use>` it) is now generated by `Predare design Firul Spotivity\cod\generator-logo\mklogo-avatar.py`. The S path is unchanged, so the thread anchors in `js/home-thread.js` still hold.
- The balls sit as in the colour icon (`assets/imagini/spotivity-256.webp`): football top-left, basketball top-right, volleyball large at bottom-left, tennis bottom-right. The straight equator of (84) is gone: the balls are separated by the S and by two outlines taken from the icon (the volleyball's top and right edge, the basketball/tennis border).
- Every line was read from the icon in logo units (icon circle mapped onto r = 95, points read on a 5-unit grid): the football's patches and seams as straight edges (its four dark patches faintly filled), the basketball's three seams, the tennis seam, and the borders of the volleyball's blue and yellow panels, all as smooth centripetal Catmull-Rom curves.
- Same clearance rules as (84): each line is cut by bisection where it comes within a fixed gap of the S outline, the rim or another ball's outline, so every end has a round cap at the same distance and nothing touches; the patch fills stop at the same gaps. The generator samples every drawn point and fails on any broken gap (worst margin printed: 0.000). One stroke (2.3) for every line.
- Symbol 7.8 KiB. The 85 generated pages were regenerated.

## 2026-12-15 (84): Line logo rebuilt from one sphere: every line exact, nothing touches (owner: „fiecare minge să aibă liniile trase perfect, să nu se suprapună nimic… totul matematic și vizual perfect, atât logo-ul de sus cât și cel de jos”)

- `<symbol id="sLogoS">` (hero and footer logo, both `<use>` it) is now generated whole by `Predare design Firul Spotivity\cod\generator-logo\mklogo-perfect.js`. The S path and the equator are unchanged, so the thread anchors in `js/home-thread.js` still hold.
- One projection for all four balls: a point at angle θ from the viewer lands at radius `95·(sin θ + θ/(π/2))/2`, front half only, so panels narrow toward the rim like a real ball (it was used for the football only; basketball, volleyball and tennis kept the old 120° equidistant view, which stretched them at the rim).
- No clip paths any more. Each line is cut on the sphere where it comes within a fixed clearance of the S outline (12 wide), the equator (1.5) or the rim (2.8), the crossing found by bisection to 30 steps, so every line ends with a round cap at the same distance from them: 3.4 units from the visible S, 2.4 from the equator and the rim. Lines are also split at seam corners, and any piece shorter than 10 units is dropped: no stubs, no slivers at the S or the equator. The generator checks every drawn point and fails if one breaks its clearance (worst margin printed: 0.000).
- One stroke for all ball lines (2.3; before 1.8 to 2.7 by ball). The highlight arc over the football was removed: it crossed the seams.
- Football: a whole pentagon in the middle of the quarter (filled only when it fits whole). Basketball: the two centre seams cross in the middle of its quarter. Volleyball: 18 panels (a cube on the sphere, three strips per face, alternating), seen from a cube corner so three strip directions meet. Each seam is drawn once, and T-joins sit exactly on the line they meet. Tennis: the classic seam (`a=.7, b=.3`), aim kept from (83).
- Symbol 4.6 KiB (was 27.5). The 85 generated pages were regenerated (`scripts/generate-seo-pages.mjs`).

## 2026-12-14 (83): Line logo: the S curved like the brand icon (owner: „fă S-ul puțin mai curbat, ca în iconița din logo”)

- The S was a gentle reversed curve (`M-10,-95 C74,-58 -74,58 10,95`, bulge ±17). It is now traced from the colour icon (`assets/imagini/spotivity-256.webp`): top bulge to the left (−21), wide bottom bulge to the right (+48), from (−4,−94.9) to (−12,94.2); Catmull-Rom smoothed into cubic Béziers. Replaced in all six places of `<symbol id="sLogoS">` (the kL/kR clip paths, closed by `A95,95 0 0 1|0 -4,-94.9Z`, and the four S strokes).
- The tennis quarter became a narrow crescent, so the tennis seam was re-aimed into it (`dirAt(56,68)`, spin 0; was `dirAt(48,48)`, spin .8): nearly twice as much seam is visible, running along the rim as in the icon.
- `js/home-thread.js?v=5`: the thread leaves the hero logo at the S's new bottom end (44% of the width) and enters the footer logo at its top end (48%, 2.5% down).
- Reproducible: `Predare design Firul Spotivity\cod\generator-logo\mk-s-iconita.py` (S) and the tennis call noted in it.

## 2026-12-14 (82): Line logo: the football quarter redrawn as a real ball (owner: „la mingea de fotbal perfecționează hexagoanele, în margine sunt prea lăbărțate și nu se vede foarte bine”)

- The handoff generator projected the football out to 120° from the view axis (azimuthal equidistant), i.e. part of the far side: the cells near the rim were stretched sideways and left open (lines ending in the dark).
- New: front half only (90°), radius = mean of orthographic and equidistant (`R·(sin θ + θ/(π/2))/2`). Cells narrow toward the rim like a real ball and close on the circle; the panels are a little larger, so they read at 200px. A hexagon sits in the middle of the quarter (aim −40,−50, spin 0), dark-filled pentagons on both sides.
- Only the two paths in `<g clip-path="url(#kL)"><g clip-path="url(#kT)">` of `<symbol id="sLogoS">` changed (hero and footer logo both use it). Reproducible: `Desktop\Spotivity\Predare design Firul Spotivity\cod\generator-logo\mkfotbal-mid.js`. Other quarters, colours and the rolling balls unchanged.

## 2026-12-14 (81): Footer logo at the hero logo's size (owner: „nu e același logo sus și jos”)

- Same symbol, but at a third of the size its strokes looked thinner and the football side busier. `#fir-end` now matches the hero logo: `min(370px, 25vw)` from 1440px, `min(200px, 52vw)` on phones, 220px in between; same drop shadow. `home-thread.css?v=5`.

## 2026-12-14 (80): Footer logo like the hero logo; smooth rolling balls (owner: „schimbă logo-ul de jos… cu cel de sus”; „fă mișcarea mingilor mai smooth… sacadat”)

- `#fir-end` gets the hero's stitch ring (`.fir-stitch`) and drop shadow; 120px (104px on phones) instead of 64px. The thread still ends at its top, into the S curve.
- Balls: no longer tied 1:1 to the scroll position (a mouse wheel scrolls in ~100px steps, so each ball jumped a step at a time). Each ball eases toward its scroll target with a 110ms time constant, frame-rate independent, in one `requestAnimationFrame` loop that runs only while a ball is still moving. Each frame reads all positions first and writes after (no forced layout between balls); only balls on screen (±40px) are redrawn; `translate3d` with 2 decimals.
- Phones: over the last 40% of a screen of scrolling, the tip line moves from 60% to the bottom of the screen, so the thread always reaches the footer logo.
- Measured (CPU x4 slower, wheel steps): 90% of frames ≤ 14ms on a phone, ≤ 7.2ms at 1528px. `home-thread.css?v=4`, `home-thread.js?v=4`.

## 2026-12-14 (79): Phones and tablets: the thread tip follows the screen (owner: „să meargă mai încet linia pe telefon… măcar să se vadă vârful cum coboară”)

- On phones the line was drawn by scroll share of its whole length, so its tip ran below the screen. Now, when the rings are small (`fir-narrow`, lane < 76px), `draw()` samples the lowest y reached every 6px along the path, and `progress()` draws up to the point where the path reaches 60% of the screen height: the tip stays visible there and comes down exactly as fast as the page scrolls. Rings light at the same height. Tip radius 4.2px on these screens (3.2 on desktop).
- Desktop (lane ≥ 76px) unchanged. Reduced motion: still drawn in full.
- `home-thread.css?v=3`, `home-thread.js?v=3`. Measured at 390x844: tip at 60–61% of the screen at every scroll position.

## 2026-12-14 (78): "Firul Spotivity" on phones and tablets: the desktop composition (done by Claude; owner: „pe desktop arată bine, pe telefon nu prea, micșorează imaginile, fă să fie cât mai aproape de desktop”, frontend-design skill applied)

- Phones (≤767px): the hero logo no longer sits in the top-right corner (the 150px empty band above the title is gone). As on desktop, it stands out behind the right edge of the gallery card: card and dots at 72% of the column, logo `min(200px, 52vw)` centred on the card's right edge (pure CSS, `css/home-thread.css`).
- Phones and tablets (≤1023px, homepage only via `.home-shell.fir-on`): a 56px lane on the left for the thread, as on desktop. Sport photos `calc(100% - 72px)` wide (smaller), their title/button and court rows shifted with them; `.home-bases-section` and `.club-registration-section` keep the same left edge, so the thread never runs behind them.
- `js/home-thread.js`: lane = 36px left of the content when the margin is ≥76px, 26px when it is 40–75px (small rings), right screen edge only below 40px (`edge`, previously `narrow`).
- 768–1439px keep the logo in the hero corner (no room beside the card). Desktop ≥1440px unchanged.
- `home-thread.css?v=2`, `home-thread.js?v=2`. Checked at 390x844, 360x740, 820x1180, 1528x684.

## 2026-12-14 (77): "Firul Spotivity": line logo, thread and rolling balls on the homepage (done by Claude; owner: „Citește Predare design Firul Spotivity/INSTRUCTIUNI-PENTRU-AI.md și implementează pe pagina principală”)

- Source: the owner-approved handoff `Desktop\Spotivity\Predare design Firul Spotivity` (mockup `previzualizare/macheta-pagina-principala.html`, `skill/SKILL.md`, `cod/fir-si-mingi.*`). Teal "Arena" tokens only.
- Restore point: tag `design-before-fir` (813ea8f, teal Arena with the 3D-icon background). The gold experiment as it was on disk: tag `design-checkpoint-2026-12-14`.
- New `css/home-thread.css?v=1` and `js/home-thread.js?v=1` (external, CSP-safe); `index.html`:
  - one hidden `<svg class="fir-defs">` with the logo `<symbol id="sLogoS">`, the thread gradient and the ball depth mask;
  - `#fir-balls` and `#fir-thread` as the first children of `.home-shell` (z-index -1: above the page background, under all content);
  - `#fir-logo` in `.welcome-visual`, a `.fir-node` ring in each `section.home-sport-hero`, `#fir-end` at the top of the footer.
- Hero logo: ≥1440px it stands out to the right of the gallery card, centred on the card, never past the screen edge. Below 1440px there is no room beside the card, so it sits in the hero's top-right corner (132px; 118px on phones) and the hero gets that room on top. This is the handoff's phone layout, used up to 1439px.
- Thread: 2.5px `#2f5a5e`, a `#9fb7b0` point at its tip, drawn while scrolling. On wide screens it runs in the left margin, just outside the photos and court rows. When that margin is under 40px (phones, tablets), it runs along the right edge with smaller rings. The thread layer is clipped to the page, so it can never cause sideways scroll.
- Balls: football, basketball, tennis, volleyball, then football at foot tennis. They alternate right and left, half outside the page, roll in 3D while scrolling, and are drawn in one `requestAnimationFrame`. Balls far from the screen are skipped.
- Only on the full homepage (all five sport sections visible). Sport, city and base pages share the template and stay plain.
- Reduced motion: the thread is fully drawn, every ring lit, the balls still. Print hides all decoration. Every piece is `aria-hidden`, does not take focus and has `pointer-events: none`.
- **Page background:** the Arena picture with 3D icons is gone on every page built from `index.html` (`.home-shell::after` keeps only the grain; `::before` is the teal gradient `#041c1b` → `#031817` → `#011012`). Reason: the approved mockup and the design skill (§4, §7) allow only the logo and the thread as decoration. To bring the icons back, delete the first `.home-shell::after` / `::before` block in `home-thread.css`.
- Checked at 1528x684, 1920x1080, 1440x900, 1366x768, 1024x768, 820x1180, 390x844 (top, sections, footer), with reduced motion, and on a sport page. New test: `supabase/tests/home-thread-browser.test.cjs`.

## 2026-11-29 (68): Catalog pages spacing (/terenuri/, sport/city, court and base pages) (done by Claude, owner: "la /terenuri/ nu sunt bine așezate, titlul e prea aproape de scris, după vin distanțe prea mari")

- Restore point: tag `design-before-catalog-layout` (c696280).
- New file `css/catalog-layout.css?v=1`, loaded last; listed in scripts/public-files.json; SEO pages regenerated.
- Cause: the global reset gives every heading margin 0, so the sport headings sat on the cards above, and the old 24px gap under them looked huge. A single court card also stretched over the whole row (auto-fit).
- Now: one 1080px column, everything on the same left edge (breadcrumb "Acasă › Terenuri", FAQ and city links used to be centred). Eyebrow 12px → title 18px → intro 24px → button. Each sport block has 40px space + thin line above, 16px to its cards, a "→" after the name. Cards use auto-fill (keep their width). "No courts yet" is a dashed box. City links are pills. FAQ left-aligned on the same column.
- Undo: delete css/catalog-layout.css, its <link> and public-files line, run `node scripts/generate-seo-pages.mjs`.

## 2026-11-29 (67): Three-bar menu rebuilt + Instagram button (done by Claude, owner: "aranjează în pagină când apeși pe cele trei linii, pe sporturi, așezare frumoasă, și adaugă un buton de Instagram")

- Restore point: tag `design-before-menu-instagram` (0a5954f).
- New file `css/home-menu.css?v=1`, loaded last in index.html (and in every generated SEO page). Listed in scripts/public-files.json.
- Menu (≤767px): "Sporturi" heading + 2-column grid of photo tiles (same photos as the hero gallery, dark fade, name bottom-left; "Tenis de picior" spans both columns; current category page gets a green outline). Below it "Mai mult": one rounded card with rows (Caută un teren, Profilul meu, Vezi baza sportivă, Înscrie-ți baza) and a chevron. At the bottom: Instagram button (Instagram gradient) → https://www.instagram.com/spotivity.ro/.
- Footer (all screen sizes): small pill "@spotivity.ro" with the Instagram icon, above the legal line.
- Markup: index.html menu now has `.home-menu-heading`, `.home-menu-sports > a.home-menu-sport`, `.home-menu-actions`; all data-* hooks unchanged, so JS and tests keep working. i18n keys home_menu_sporturi / home_menu_mai_mult / home_instagram in js/home.js (`?v=12`).
- Undo: delete css/home-menu.css + its <link> + public-files line, restore the old menu markup and footer from the tag, run `node scripts/generate-seo-pages.mjs`.

## 2026-11-25 (66): Arena icons pulled in from the edges (done by Claude, owner: "centrează iconițele puțin mai pe mijloc, se taie mult din ele și pe desktop și pe telefon")

- Restore point: tag `design-before-icons-centred` (d80ff71).
- fundal-arena.mjs positions/sizes: every icon now fits whole in the free margins (checked at 1440x900, 1920x1080 and 390x844) without touching the text, the photo or the 01-02-03 steps. Desktop: basketball, medal, big stopwatch, trophy, football, racket, small stopwatch, volleyball moved in and a bit smaller; hoop + small basketball + dashed shot moved right/down off the steps. Phone: basketball (+ its light trail), jersey, racket, stopwatches, volleyball, whistle, trophy, football moved in/smaller.
- `design-background.css?v=67`; SEO pages regenerated.

## 2026-11-25 (65): Arena balls redrawn as lit balls, football in particular (done by Claude, owner: "iconițele puțin mai frumoase, mingea de fotbal în special")

- Restore point: tag `design-before-ball-polish` (2f9b1ab).
- scripts/design/fundal-arena.mjs, ball(): the football is now a real ball under floodlights (light mint panels `soccerBody`, dark pentagons `soccerPent`, fine dark stitched seams, deep far-side shadow `soccerShade`, rim light, specular highlight) instead of a dark sphere with glowing wireframe seams. Basketball/volleyball/tennis use the same lit look (own body gradients bbBody/vbBody/tnBody, dark grooves, pale tennis seam). Re-generated the CSS vars (74 / 54 KB).
- `design-background.css?v=66`; SEO pages regenerated.

## 2026-11-25 (64): UNDO back to the design of 22.11 ~18:00 (commit 89d0059, Arena at v=17) (done by Claude, owner: "dă undo până la schimbările din 22.11 ora 18 aprox")

- Restore point of what was undone: tag `design-before-undo-2211` (8c945e1, Space Cadet).
- Design files set to their 89d0059 state: css/design-background.css (served as ?v=65), css/design-legal.css (?v=3), scripts/design/fundal-arena.mjs; hero markup back to `<h1 class="welcome-brand">Spotivity</h1>` + tagline (the SEO keyword h1 is gone from the page; i18n key home_welcome_title kept, unused); theme-color #101a14 on index + legal pages.
- Removed: Outfit/Unbounded fonts, js/design-ambient.js, fundal-final-*.webp + preload lines, scripts/design/fundal-final.mjs and fundal-raster.mjs (all still in git history). build-public.mjs keeps allowing assets/fonts/*.woff2 (harmless).
- Kept (not design): analytics, account deletion, SEO addresses, speed work, gallery pause button and JS fixes, admin/owner h1→h2 heading changes.
- Tests seo-schema-browser and public-resilience-browser expect "Spotivity" as the h1 again (both pass locally with Edge).

## 2026-11-25 (63): Whole public site in the Space Cadet palette, no green/blue gradients (done by Claude, owner: "schimbă peste tot unde e curcubeu cu Space Cadet, fă să fie frumoasă toată pagina")

- Restore point: tag `design-before-space-cadet` (ee73dcc).
- Mechanical colour map over design-background.css and design-legal.css (every hex/rgba of the green-teal theme to its Space Cadet pair): base #070b1a/#0a0f24, panels #10183a-#1d2951, lines #26305a, main action #a9b6ec (hover #c6d0f7, ink #0d1330), labels #8c9ce0, text #c8cfe8/#e9ecf8. Status colours in style.css untouched.
- theme-color #070b1a on index + legal pages; design-legal.css?v=2, design-background.css?v=64; SEO pages regenerated.

## 2026-11-25 (62): Display font Unbounded, ambient light from the photo, tilt, Space Cadet edge light (done by Claude, owner: "fă mai bine de atât", then "lumina care se plimbă în tema Space Cadet, nu curcubeu")

- Restore point: tag `design-before-ambient` (c53c892). Undo = delete the last block of design-background.css, `js/design-ambient.js` + its <script> and manifest entry, the unbounded fonts in the manifest; regenerate SEO pages.
- Unbounded (SIL OFL 1.1, npm @fontsource-variable/unbounded 5.3.0) subset with fontTools to Latin + ăĂ ȘșȚț őŐűŰ: latin 43 KB + ext 4 KB. Used for "Spotivity", photo titles and sport headings.
- `js/design-ambient.js`: sets `--design-ambient` (blurred copy of the photo on screen behind the gallery) and the pointer tilt/glare vars on `.welcome-photo-frame` (mouse only, off with reduced motion).
- Hero text rises in once on load (staggered); main button light sweep on hover.
- Running edge light and aurora recoloured to Space Cadet tones (#1D2951 → #4a5a9c → #a9b6ec → #e8ecff), 7 s per turn; ambient light toned down (saturate .9, opacity .5).
- `design-background.css?v=63`; SEO pages regenerated.

## 2026-11-25 (61): Outfit font + light around the gallery photos (done by Claude, owner gave a free hand)

Owner: "mai joacă-te puțin cu fonturile și lumina în jurul imaginilor care se mișcă, poți mai mult".

- Restore point: tag `design-before-fonts-light` (cefda81). Undo = delete the last block of design-background.css, the two font entries in scripts/public-files.json (and optionally assets/fonts/).
- Font: Outfit variable (SIL OFL 1.1, from npm @fontsource-variable/outfit 5.3.0), self-hosted in `Idee Site/assets/fonts/` (latin 32 KB + latin-ext 15 KB, licence OFL-Outfit.txt). `scripts/build-public.mjs` now also allows `assets/fonts/*.woff2` (CSP font-src 'self' already allowed it). Public pages only (`.pagina-publica`).
- Gallery: slow rotating green/blue aurora behind the photo (`.welcome-art::before`, transform only), a light running around the photo edge (`.welcome-photo-card::after`, conic + @property, 6 s), hover zoom 1.04 + stronger glow; sport section photos get the same glow, static. All motion off with prefers-reduced-motion.
- `design-background.css?v=62`; SEO pages regenerated.

## 2026-11-25 (60): "Stadion seara" background, no icons (done by Claude, owner gave a free hand)

Owner: "îți dau mână liberă la designul din spate; în momentul de față nu îmi place deloc".

- Restore point: tag `design-before-stadium-light` (2fd9568). Undo = delete the last block of design-background.css ("Stadion seara").
- The line-art icon tile (fundal-final-*.webp) is no longer shown (files kept). New: calm dark base #020c0e, two soft floodlight beams from the top corners (green left, blue right, conic + radial gradients), a green light pool low on the screen, and pitch lines seen from the stand (~1 KB SVG, opacity .085 desktop / .065 phone, faded out in the top 30-75% so nothing sits behind the hero text). Static, fixed layer.
- `design-background.css?v=61`; SEO pages regenerated.

## 2026-11-25 (59): Accent line under "Spotivity" removed (done by Claude, at the owner's request)

Owner: "vreau sa imi scoti linia colorate de sub titlul Spotivity".

- Removed the `.welcome-brand::after` rule (72x4 px green→blue line). Everything else from (58) stays.
- Undo: put the rule back (see commit of (58), 3b2007f).
- `design-background.css?v=60`; SEO pages regenerated.

## 2026-11-25 (58): Hero text on longer lines, more colour (done by Claude, at the owner's request)

Owner: "scrisul de sub Spotivity să fie mai lung, nu-l restrânge pe rânduri; aruncă niște culori ca să arate mai frumos, mai captivant".

- Restore point: tag `design-before-hero-colours` (e4982cf).
- h1 and tagline without the 24ch / 26ch limit; on screens ≥1100 px the h1 stays on one line (28–38 px). Paragraph up to 52ch.
- h1 in a green→blue gradient (#4ade80 → #22c55e → #38bdf8, the site's two colours; plain text in Windows high-contrast), tagline light mint #bfeee0, a short green→blue line under "Spotivity", a soft green/blue glow behind the hero text, and a coloured glow around the photo card. Static.
- `design-background.css?v=59`; SEO pages regenerated.

## 2026-11-25 (57): The whole reference design back (theme, colours, background), only the current hero text kept (done by Claude, at the owner's request)

Owner: "vreau fundalul de-l ai în folder, nu acesta cu spirala, tema, culorile, tot, în afară de scrisul de acum".

- Restore point: tag `design-before-reference-theme` (000cb5c).
- `design-background.css` is the file of 21.11 (commit d86f0eb, the state in `Modificari/Design/calereferinta.jpeg`): Fundal Final tile, blue labels (01/02/03, prices, cities), green buttons, teal surfaces, footer bar. The tile now comes from the WebP files of (56) instead of the data URI.
- Kept from now: the hero text and its styles (brand "Spotivity", h1 "Rezervă terenuri de sport online", tagline), the carousel pause button, the phone width guard. The single-accent variables, the vortex, the left veil, the 100lvh scroll layer and the transparent footer of 22–25.11 are gone with the old file.
- `design-background.css?v=58`; SEO pages regenerated.

## 2026-11-25 (56): Reference line-art tile back ("Fundal Final"), everything else unchanged (done by Claude, at the owner's request)

Owner: "uită-te din nou pe poza de referință și adu-mi modelul acela înapoi, dar păstrează-mi titlurile și restul așa cum e" (reference: `Desktop\Spotivity\Modificari\Design\calereferinta.jpeg`).

- Restore point: git tag `design-before-reference-tile` (commit a694b8b = the vortex). `design-before-hero-refine` = before both changes.
- `scripts/design/fundal-final.mjs` restored from d86f0eb (the line-art tile of 21.11: sport icons, crosses, dots, emerald ribbons). It now renders WebP files through `fundal-raster.mjs` instead of writing a data URI: `fundal-final-desktop.webp` (double panel, 1641×2400, 150.6 KB) and `fundal-final-mobil.webp` (one column, 1094×3200, 104.1 KB).
- CSS as on 21.11: tile repeated, 1160 px wide (1000 px under 1024 px), phones ≤640 px one column at 100% width, repeat-y; the layer stays fixed. The left veil of (55) removed. The vortex pictures `hero-fundal-*.webp` deleted (fundal-arena.mjs can still make them).
- Titles, colours (single green accent), fonts, carousel pause, h1 unchanged from (55).
- Bug fix in `home-gallery.js`: the IntersectionObserver read `entries[0]` (the oldest) when several entries arrived together, so after a fast scroll the gallery thought it was off screen and stopped rotating; now it reads the last entry.
- `design-background.css?v=57`, `home-gallery.js?v=10`; preloads point to the new files; SEO pages regenerated.

## 2026-11-25 (55): Hero refinement: vortex behind the photo, single green accent, SEO h1, carousel pause, WebP background (done by Claude, owner's brief)

- **Restore point: git tag `design-before-hero-refine` (commit 61606ba).** Owner: "dacă îți zic undo adu site-ul la designul inițial" = go back to this tag.
- Background: vortex centre moved from 800,500 to 1140,515 (behind the photo card); small galaxies (`universe`) and the whistle removed, stars/dust cut by ~60%, 5 balls (soccer accent, basketball, tennis, volleyball, small soccer) placed around the card, none over the text. Phone: vortex low (273,1000), 4 balls, darker.
- The scenes are no longer data URIs in the CSS: `scripts/design/fundal-raster.mjs` renders them (Edge + Playwright from the test folder) to `assets/imagini/hero-fundal-desktop.webp` (1920×1200, 55.3 KB) and `hero-fundal-mobil.webp` (800×1732, 27.2 KB). `design-background.css` went from 532 KB to ~27 KB. Served with `background-size: cover` and the existing portrait/≤640px media query; both are preloaded with `<link rel="preload" media=…>`.
- CSS veil `#0b1410` at 55%→0 over the left half (wide) and 35% all over (portrait). Static, no animation.
- Single accent: `--accent #22c55e`, `--accent-hover #4ade80`, `--accent-text #052e16`; `--design-green*` and `--design-blue` now point to them (step numbers, prices, cities, eyebrows, dots, focus rings and hovers are green). Contrast: 8.5:1, 6.5:1 (button text), 11.1:1 (hover).
- Hero markup: `<p class="welcome-brand hero-brand">Spotivity</p>`, `<h1 class="welcome-title" data-i18n="home_welcome_title">Rezervă terenuri de sport online</h1>` (HU "Foglalj sportpályát online", EN "Book sports courts online"), tagline unchanged. Admin "Setări <oraș>" and owner workspace headings are `<h2>` now.
- Carousel pause/play button back (`data-gallery-toggle`, `aria-pressed`, labels in `public-i18n.js`); rotation also stops on mouse hover, keyboard focus and reduced motion. Second photo has `width/height` + `loading="lazy"`. Mobile: hero and card `max-width: 100%`, `box-sizing: border-box`.
- Versions: `design-background.css?v=56`, `admin.css?v=7`, `admin-theme.css?v=3`, `owner-home.css?v=8`, `home-gallery.js?v=9`, `public-i18n.js?v=6`, `owner-home.js?v=17`, `admin-court-view.js?v=9`; SEO pages regenerated.

## 2026-11-24 (54): Title "Spotivity" (not uppercase); constellations removed (done by Claude, at the owner's request)

Owner: "write spotivity with only the S capital, the rest small", then "it's too busy, remove the constellations".

- `h1.welcome-brand` in `design-background.css`: `text-transform: none` (was uppercase) and letter spacing -.01em (was .05em / .04em on phones). The page text is already "Spotivity", so it now shows as written. This also matches the tests that expect the h1 "Spotivity".
- Constellations off on wide and phone: the lists were renamed `constellationsOff` in `fibWide` / `fibPhone` (kept for reference); rename them back to `constellations` to show the real constellations again (or use tag `design-before-real-constellations` for the sport ones).
- Picture size: wide 309 KB, phone 189 KB. Static. `design-background.css?v=55`; SEO pages regenerated.

## 2026-11-24 (53): Real constellations instead of the sport/quote pictures (done by Claude, at the owner's request)

Owner: "I don't really like the constellations, delete all of them and maybe put some spectacular constellations that exist, centre them nicely so they don't interleave with the Fibonacci spirals, so they look good on each side, on laptop and desktop".

- **Restore point: git tag `design-before-real-constellations` (commit 3496f88, pushed)** = the sport/quote constellations. `design-before-constellations` = none at all.
- All earlier constellations removed (letters, quotes, sport shapes and their code). New `REAL` set in `vortex()`: Orion, Big Dipper (Ursa Major), Cassiopeia, Cygnus, with star positions as in the sky (north up) and real magnitudes: brighter stars are bigger, stars brighter than magnitude 2 sparkle (a thin cross, longer under magnitude 1). Colours as in the sky: Betelgeuse orange (#ffd3a8), Rigel blue-white (#d4e8ff), Albireo gold. Orion carries a soft nebula in its sword (`cnNeb`). Lines are thin and soft (opacity .24 wide, .32 phone).
- Wide: one in each free corner, away from the arms and the text: Big Dipper top left (290,225), Cassiopeia top right (1105,245), Orion bottom left (320,918), Cygnus bottom right (1250,930). Phone: Big Dipper right of the title, Orion right of the button, Cassiopeia between the link and the steps. A tiny galaxy moved from 1250,940 to 1060,965.
- Picture size: wide 317 KB, phone 195 KB; `design-background.css` 546 KB (155 KB gzipped). Static. `design-background.css?v=54`; SEO pages regenerated.

## 2026-11-24 (52): The same constellations on desktop and phone, calmer (done by Claude, at the owner's request)

Owner: "on phone and desktop the constellations are not the same, please make them roughly the same, keep the proportions and whatever is needed to work well, and work more on the constellations so they don't load the screen too much and are nicer".

- One set on both: "DO IT NOW", "GAME ON", soccer ball, tennis ball, basketball, cup, with the same proportions between them, each in a free spot of its screen. Phone positions: GAME ON right of the title, tennis right of the paragraph, soccer right of the button, cup right of the link, DO IT NOW between the link and the steps, basketball between the steps and the gallery.
- Less busy on desktop: racket, hoop and volleyball constellations removed (shapes kept in the generator).
- Calmer style: sparkle crosses rarer (about 1 in 6 on pictures, 1 in 17 on letters) and finer, lines a little softer (opacity .38, width 1.1), halo narrower.
- Picture size: wide 345 KB, phone 220 KB; `design-background.css` 606 KB (165 KB gzipped). Restore point unchanged: tag `design-before-constellations`. Static. `design-background.css?v=53`; SEO pages regenerated.

## 2026-11-24 (51): Constellations: quotes instead of SPOTIVITY, ball constellations, more visible (done by Claude, at the owner's request)

Owner: "work a bit more on these constellations, they don't show very well; I don't really like that spotivity; put some quotes, 'do it now' things like that, in constellations, but make them really beautiful; add a ball constellation here and there".

- SPOTIVITY removed. Quotes: wide "DO IT NOW" under the steps (425,880, size 46) and "GAME ON" at the top beside the big ball (1085,262, size 28); phone "DO IT NOW" between the link and the steps.
- New letters (A D E G H L M N R U W added to S P O T I V Y), wider spacing (gap 0.42) and a space character. New ball constellations: `soccer`, `tennis`, `basket`, `volley`. Wide: soccer ball bottom right, tennis ball top centre-left, basketball on the right edge, volleyball at the bottom; phone: a soccer ball on the right.
- More visible and prettier: brighter star cores, a larger soft glow (`cnGlow`), a faint halo along every line plus the fine line (opacity .45, width 1.2), and about one star in four on the pictures sparkles with a thin four-pointed cross (rarer on the letters, so they stay readable).
- Two tiny galaxies moved out of the way. Picture size: wide 360 KB, phone 203 KB; `design-background.css` 598 KB (164 KB gzipped).
- Restore point unchanged: tag `design-before-constellations`. Static. `design-background.css?v=52`; SEO pages regenerated.

## 2026-11-24 (50): Hidden constellations and SPOTIVITY written in stars (done by Claude, at the owner's request)

Owner: "the first option with constellations is superb, can we also write spotivity, as it is now, in constellations?".

- **Restore point: git tag `design-before-constellations` (commit 7a16bb3, pushed).** Undo = delete the `constellations` lists in `fibWide` / `fibPhone` (or restore `scripts/design/fundal-arena.mjs` from the tag), re-run the generator, bump `?v=`, regenerate the SEO pages.
- `constellations` option in `vortex()`: pictures drawn as on a star chart, brighter stars (with a soft glow `cnGlow`, uneven size and brightness) joined by very fine lines. Letters S P O T I V Y and shapes `racket`, `cup`, `hoop`, `ball` are defined in a unit box; each entry is `{ text | shape, x, y, size, rot, star, line, lw }`.
- Wide: SPOTIVITY under the steps (430,880, size 52), a tennis racket top left (290,228), a cup on the right edge (1512,405), a basketball hoop bottom left (95,828). Phone: SPOTIVITY between the link and the steps (388,765, size 32). The small galaxy at 270,880 moved to 175,965 to make room.
- Picture size: wide 328 KB, phone 197 KB; `design-background.css` 560 KB (157 KB gzipped). Static. `design-background.css?v=51`; SEO pages regenerated.

## 2026-11-24 (49): Every small galaxy carries the balls, true 1:1 scale (done by Claude, at the owner's request)

Owner: "you did it fairly well, but I want the small galaxies to have icons too; take the big one and make it 1:1 but at the small, current scale".

- The ball sequence of the big galaxy is now drawn in every small galaxy, the tiny ones too (before: only r >= 40).
- True 1:1 scale: a mini ball's radius is exactly its distance from the centre × the same size factor as on the big galaxy (before: at least 1.8 units, which made the small balls too big). Balls that would be under ~1 px (radius < 0.8) are skipped.
- Picture size: wide 311 KB, phone 189 KB; `design-background.css` 534 KB (153 KB gzipped).
- Restore point unchanged: tag `design-before-universe`. Static. `design-background.css?v=50`; SEO pages regenerated.

## 2026-11-24 (48): No hard end at the bottom; main galaxy centred and smaller; more tiny galaxies (done by Claude, at the owner's request)

Owner: "the background stops abruptly at the bottom, can't we lengthen it a bit; centre the main sequence in the middle, make it a little smaller and add a few more tiny sequences".

- Bottom: the eased fade of the background layer (`.home-shell::after`, top gradient) now covers only the last 7% of the screen (was 16%), so the galaxy runs on to the bottom; the very bottom still matches the browser bar.
- `extend: [top, bottom]` in `vortex()` (wide 300/320, phone 60/460): the base colour, the glows, the stars and the loose sky stars are drawn past the picture, so taller screens show no edge (there was a visible horizontal line at the end of the picture on e.g. 1280×1024).
- Main galaxy centred and smaller: wide centre 800,500 (was 800,540), r0 9 (was 12); phone 273,592, r0 7 (was 9). Bulge smaller to match. The soccer ball that landed on the steps moved from 1:8 to 1:7.5.
- More tiny galaxies (no balls under r 40, no haze under r 40): wide 7 on the sky + 4 past the picture (top/bottom, for tall screens); phone 1 + 3 below the picture.
- Smaller encoding: star points are written as sorted relative moves (`dotPath`), arm haze outlines are coarser. Picture size: wide 286 KB, phone 178 KB; `design-background.css` 497 KB (143 KB gzipped).
- Restore point for the whole universe step unchanged: tag `design-before-universe`. Static. `design-background.css?v=49`; SEO pages regenerated.

## 2026-11-24 (47): The small galaxies carry the balls of the big one, 1:1 in miniature (done by Claude, at the owner's request)

Owner: "can't you put some icons too? take the big sequence 1:1 and transpose it really small".

- Each small galaxy carries the same balls as the big one (same `balls` list: same arm, quarter turn, kind and size factor), scaled with the galaxy. The trails lie in the galaxy's tilted plane (one shared gradient `miTrail`, 10 points each); the balls stay round and are lit from the centre of their own galaxy.
- Every icon kind is drawn once in `<defs>` (`mi-<kind>`) and reused with `<use>`, so the miniature balls cost little.
- Picture size: wide 253 KB, phone 183 KB. **`design-background.css` is now 468 KB (147 KB gzipped)** and it is a render-blocking stylesheet; worth moving the pictures out of the CSS later if load time matters.
- Restore point unchanged: tag `design-before-universe`. Static. `design-background.css?v=48`; SEO pages regenerated.

## 2026-11-24 (46): The small galaxies are the big one in miniature (done by Claude, at the owner's request)

Owner: "on those galaxies, can you make the same Fibonacci sequences as on this big one, but at a much smaller scale?".

- Each small galaxy now has the same structure as the big one: 3 bright arms and 5 faint arms between them (3 + 5 = 8), every arm a golden spiral (×φ per quarter turn, reaching the galaxy's radius after 8.5 quarter turns), a soft haze along each arm, stars scattered around the arms (gaussian, even in radius) and a bright core. Each galaxy starts at its own turn (`spin`), so they don't look copied.
- Slightly bigger so the arms read: wide r 110 / 85 / 52 / 42 / 34, phone 58 / 36 / 28. The `arms` key of a small galaxy is no longer used.
- Smaller file: star and haze coordinates are whole units, haze outlines use a coarser step (0.16). Picture size: wide 213 KB, phone 155 KB.
- Restore point is unchanged: tag `design-before-universe`. Static. `design-background.css?v=47`; SEO pages regenerated.

## 2026-11-24 (45): A universe: small far-away galaxies around the main one (done by Claude, at the owner's request)

Owner: "shall we make more of these galaxies, so it looks like a universe? do a little, and if I say undo, bring back the initial form".

- **Restore point: git tag `design-before-universe` (commit 61d9525, pushed).** "Undo" for this step = restore `scripts/design/fundal-arena.mjs` from that tag (or just delete the `universe` lists in `fibWide` / `fibPhone`), re-run `node scripts/design/fundal-arena.mjs`, bump `design-background.css?v=` and regenerate the SEO pages.
- `universe` option in `vortex()`: small galaxies in the free corners, each a two-armed golden spiral of stars with a bright core, squashed and turned (`tilt`, `rot`) as galaxies look in the sky; one is slightly bluish (`tint` #bfe6ff), one has 3 arms. Wide: 5 (top right, bottom right, left edge, bottom centre, right edge); phone: 3 (top right, beside the steps, top left).
- Picture size: wide 193 KB, phone 155 KB. Static. `design-background.css?v=46`; SEO pages regenerated.

## 2026-11-24 (44): Golden vortex becomes a galaxy: 3 + 5 star arms (done by Claude, at the owner's request)

Owner: "shall we put more Fibonacci sequences, so it looks like a galaxy?".

- `galaxy` option in `vortex()` (on for wide and phone): the 3 arms of the balls become bright lanes of stars, and 5 fainter arms run between them (3 + 5 = 8 arms, all Fibonacci numbers; every arm is a golden spiral, ×φ per quarter turn).
- Stars are scattered around each arm with a gaussian spread (`width` 0.05 of the radius) and spread evenly in radius, so the outer arms are starry too; about 4% are bright stars. Wide: 560 stars per main arm, 240 per faint arm, 90 loose stars in the sky; phone: 400 / 170 / 50. Stars over the text or the photo are at 35%.
- A soft bulge lights the core (`vxBulge`, r 160 wide / 110 phone); the arm haze is a little stronger (`haze` 0.04) and the faint arms have their own haze. The sunflower dust is replaced by the stars when `galaxy` is on.
- Arm outlines are sampled more coarsely (step 0.12), which keeps the file small. Picture size: wide 168 KB, phone 143 KB. Everything stays static. `design-background.css?v=45`; SEO pages regenerated.

## 2026-11-24 (43): Golden vortex: lit from the centre, one green accent, cleanup (done by Claude, at the owner's request)

Owner: "what other ideas do you have, to make it look even better?", then "I don't want the mouse effect, I want everything static". Done: cleanup, light from the centre, one accent (static only, no animation).

- Light from the centre: every ball is turned so that its highlight (at about -124° in the ball drawing) faces the centre of the vortex; the side away from the centre falls into shadow. The props (whistle) are not turned.
- One accent: the big top ball (wide 0:7, phone 0:6.5) has a thin outline and a soft glow in the green of the "Rezervă un teren" button (#22c55e, `accent: true` in the ball's options; gradient `vxAccent`).
- Cleanup, wide: removed the ball that seemed to come out from under the photo (0:8) and the small one on the left edge whose trail ran beside the text (1:8.5). Wide now 9 icons.
- Cleanup, phone: at most one ball per arm within a quarter turn, so every trail is whole (removed 2:5 volleyball and 1:6.5 basketball; the whistle at 2:5.5 is now a basketball). Phone now 7 icons.
- Picture size: wide 149 KB, phone 136 KB. `design-background.css?v=44`; SEO pages regenerated.

## 2026-11-24 (42): Golden vortex: full trail for the big top ball, comet sparks (done by Claude, at the owner's request)

Owner: "still not good, look at the tennis ball on desktop, it seems rather empty behind it; how do you think we could make it nicer?".

- Cause: the big ball at the top (0:7) and the soccer ball in front of it (0:6.5) sat on the same arm, too close, so its trail always ran into the soccer ball and had to be cut to a stub. Now there is one ball there (soccer, the main sport) with a full, long trail (`span` 1.6). The soccer ball at 0:6.5 is gone.
- Every trail now leaves a few points of light behind it, like the dust of a comet (`sparks`, more and bigger for bigger balls), so the space behind a ball is never empty.
- Trails can bend away from the arm (`drift` in the optional 5th ball item); not used at the moment. `VXDBG=1` prints each ball's trail length.
- `design-background.css?v=43`; SEO pages regenerated.

## 2026-11-24 (41): Golden vortex: clean layers, no effect over an icon (done by Claude, at the owner's request)

Owner: "it looks fairly good, work a bit more on the graphics, some effects overlap the icons".

- Layers are now drawn in this order: all glows, then all trails, then all icons. One icon's glow never lies over another icon.
- Each trail is cut short where it would come near another icon, so it ends in the open instead of running into the next ball on the arm (e.g. the big basketball at the top no longer trails into the soccer ball).
- Every icon sits on a soft dark contact disc (`vxShade`) that separates it from the trails and haze behind it. Small (far) icons are drawn first, big (near) ones on top.
- The generator warns when two icons almost touch. `design-background.css?v=42`; SEO pages regenerated.

## 2026-11-24 (40): Golden vortex: more icons, no abrupt ends (done by Claude, at the owner's request)

Owner: "it looks more ok; could you add a few more icons and make it not end so abruptly?".

- More icons along the arms: small ones born at the centre (wide: tennis, soccer, volleyball at 4–4.5 quarter turns; phone: tennis, soccer, volleyball) and smaller ones further out (wide: tennis at 0:8 and 1:8.5; phone: soccer at 1:7). Wide now 13 icons, phone 9.
- The haze of the arms fades in from the centre and out towards the screen edges (radial mask `vxFade`), so the spirals never stop abruptly.
- Picture size: wide 153 KB, phone 137 KB. `design-background.css?v=41`; SEO pages regenerated.

## 2026-11-24 (39): "Golden vortex" background; white, larger title (done by Claude, at the owner's request)

Owner: "I don't like how it looks, it's very ugly, let's make it more dynamic, more natural, I leave it to you; make the Spotivity title a bit bigger and white".

- New composition `vortex()` in `scripts/design/fundal-arena.mjs`, on through the `vortex` key in `fibWide` / `fibPhone` (it takes priority over `sunflower`, which stays in the file). Three golden spirals turn out of the screen centre (r = r0·φ^(quarter turns), so each quarter turn is φ times wider). A few balls fly out along them, each with a tapered light trail, so the picture moves. Further out the balls are bigger. Wide: 8 icons (tennis ×2, volleyball, soccer ×2, basketball, whistle); phone: 5.
- Behind them the arms are only a very soft haze (no line), and a fine dust of light lies around the centre in sunflower order (golden angle), thinning outwards at random.
- Icons are placed by `[arm, quarter turns, kind, size]`; `--dry --debug --svg <prefix>` writes the overlay with every arm:quarter position. Icons over text/photo are drawn at 40%.
- Title `h1.welcome-brand`: white (was `--design-blue`), `clamp(40px, 4vw, 59px)` (was 36/3.6vw/53), phone `clamp(32px, 9.4vw, 40px)` (was 29/8.5vw/36).
- Picture size: wide 120 KB, phone 100 KB. `design-background.css?v=40`; SEO pages regenerated.

## 2026-11-24 (38): Golden-ratio fade and depth for the sunflower icons (done by Claude, at the owner's request)

Owner: "I don't really like it, it looks like the WhatsApp background; add a fade at golden-ratio distances to the icons and try to make it nicer".

- `goldenFade: { r0, low }` in `sunflower()`: rings of light around the centre at r0·φ^k (wide r0 60, phone 45); between two rings the icons fade down to `low` (0.25) of their brightness, as a soft wave.
- Depth: each icon is randomly one of three sizes in the golden ratio, 1 : 1/φ : 1/φ² (1 in 5 big, 2 in 5 middle, 2 in 5 small), and the smaller ones are fainter by the same ratio, so the field looks deep instead of a flat wallpaper.
- `iconFill` 0.8 (big icons a bit bigger), `iconOp` wide [.95, .75, .42, 0], phone [1, .9, .55, 0]. Sizes: wide 109 KB, phone 90 KB. Removing `goldenFade` returns to the flat version. `design-background.css?v=39`; SEO pages regenerated.

## 2026-11-24 (37): Icons in the sunflower mixed at random (done by Claude, at the owner's request)

Owner: "put the icons more randomly, not so one after another".

- In `iconSeeds` mode the kind is now picked at random for each seed (its own seeded generator, so the picture is the same on every run), and never the same as the nearest neighbours in the packing (n-8, n-13, n-21, n-34). The ball turn (one of three) and the lean of the whistle/stopwatch (±25°) are random too.
- Positions, sizes and brightness are unchanged. `design-background.css?v=38`; SEO pages regenerated.

## 2026-11-24 (36): Sunflower made of icons instead of dots (done by Claude, at the owner's request)

Owner: "instead of those dots, make them a bit sparser and put the icons".

- `sunflower()` has a new mode `iconSeeds: true` (now on for wide and phone): every seed is a small icon (tennis, whistle, stopwatch, volleyball, basketball, soccer). Each icon is drawn once in `<defs>` (balls in three turns) and placed with `<use>`, so a seed costs about 60 bytes.
- Sparser seeds: wide c 32 (was 19), phone c 28 (was 15); the icon is 62% of the distance between neighbours (`iconFill`), so there is space around each one.
- The kind is the same along each of the 21 spirals (`n % 21`), so the spirals show through the pattern without any line.
- Brightness falls off with the distance from the centre (`iconOp` .75 → .55 → .32 → 0); over the text or the photo it is ×0.3 (`seedDim`). The separate big icons are off in this mode.
- Picture size: wide 120 KB, phone 93 KB (dots version: 71 / 65). Removing `iconSeeds` brings the dots back. `design-background.css?v=37`; SEO pages regenerated.

## 2026-11-24 (35): Sunflower without drawn spirals, packed like a real flower head (done by Claude, at the owner's request)

Owner: "I want it to be like in nature, the spiral lines should not be drawn, like the sunflower, as natural as possible".

- `sunflower()` rewritten: no arm lines any more. The seeds are packed densely (wide c 19, phone c 15, out to rMax 980 / 760), so they almost touch and the 21/34/55 spirals appear by themselves, as in a real sunflower head.
- Each seed is a small oval pointing away from the centre (a short stroke with round ends, grouped by width so the picture stays small: wide 71 KB, phone 65 KB). The centre seeds are smaller and brighter, with a soft glow; the seeds fade towards the edges (gradient `seedG`). A small seeded jitter in position and size makes it look grown, not drawn.
- The icons keep their old places (three of the 21 spirals of the wider sunflower, `iconC`), each moved onto the nearest seed; the seeds under an icon are left out. Over the text or the photo the seeds are drawn at 30% (`seedDim`), the icons at 40%.
- `design-background.css?v=36`; SEO pages regenerated.

## 2026-11-24 (34): "Sunflower" background: many Fibonacci spirals at once (done by Claude, at the owner's request)

Owner: "it is not really centred", then "should we put several sequences? how do you think it looks better".

- New composition `sunflower()` in `scripts/design/fundal-arena.mjs` (Vogel's model of a sunflower head): seed n at n × 137.5° (the golden angle), radius c·√n, centred on the screen (wide 800,540; phone 273,600). The seeds are small points of light; the 21 spiral arms are drawn faintly, so several Fibonacci spirals show at once.
- The icons (tennis, whistle, stopwatch, volleyball, basketball, soccer, repeating) sit on three evenly spaced arms (2, 9, 16; every second seed on desktop), growing with the distance from the centre. Over the text or the photo they are drawn at 40%.
- The single-spiral composition (`fibonacci()`, `chain` / `items`) is still in the file: remove `sunflower` from `fibWide` / `fibPhone` to use it again. `iconArms: 'auto'` picks the arms with the most clear icons.
- `design-background.css?v=35`; SEO pages regenerated.

## 2026-11-24 (33): Fibonacci background centred; icons repeat along the spiral at the golden ratio; text halo (done by Claude, at the owner's request)

Owner: "centre it more on desktop and phone", then "the icons should start from one point and repeat at the same ratio as the spiral, as distance between them", then "do the golden ratio and where it comes over the text, make the text show more".

- The eye of the spiral is at the centre of the screen (wide 800,500; phone 273,600, unit 0.6).
- `chain` in `fibonacci()`: one icon per Fibonacci square (step 1), starting at square 7, so the distance between two neighbours grows by the golden ratio; the six icons repeat in order (tennis, whistle, stopwatch, volleyball, basketball, soccer). Sizes grow by 1.2 per step (the golden ratio would make the outer icons huge). Icons outside the screen are left out.
- Icons that pass behind the welcome text or the photo are drawn at 45% opacity (`chain.dim`).
- `design-background.css`: the welcome text (title, tagline, paragraph, link, steps) has a soft dark halo (`text-shadow`), so it reads clearly over the spiral.
- The hand-placed `items` list still works when `chain` is not given. `design-background.css?v=34`; SEO pages regenerated.

## 2026-11-24 (32): Fibonacci background brighter and clearer (done by Claude, at the owner's request)

Owner: "it does not show very well, work on it more".

- Lighter ball and object bodies, a softer form shadow, stronger sheen; seams and dial lines much more visible (`fibBrightDefs`, `fibBrighten`, used only by the Fibonacci composition).
- A soft light and a thin light ring around every icon; brighter spiral line, Fibonacci squares a bit more visible, stronger flight trails; icons about 10-20% bigger.
- `design-background.css`: the bottom fade of the background layer now covers only the last 16% of the screen (was 40%), so the icons near the spiral's eye are no longer darkened. The very bottom still ends in #011012 (no visible band against the phone bar).
- `design-background.css?v=33`; SEO pages regenerated. Checked at 1440×900, 1920×1080 and 390×844.

## 2026-11-24 (31): "Fibonacci" background: stopwatch, whistle and balls on a Fibonacci spiral (done by Claude, at the owner's request)

Owner: "I don't really like the background, I want it more coherent and beautiful; now it is arranged very badly. I want these icons, made very nicely: stopwatch, whistle, balls, the ball flight effects; arrange them along Fibonacci to start with, to see how it looks".

- `scripts/design/fundal-arena.mjs` draws the classic Fibonacci spiral: a quarter circle in each square of the tiling 1, 1, 2, 3, 5, 8, 13, 21, ... (`fibTiling`). The squares themselves are drawn barely visible.
- The eye of the spiral sits below the content, between the text and the photo; the spiral grows between them and sweeps over the content, so the large turns run through the free space at the top.
- Only the owner's icons: tennis ball, whistle, stopwatch, volleyball, basketball and soccer ball, in that order outwards. Each icon's size follows its Fibonacci square (small near the eye, big outside).
- Each ball flies outward along the spiral and leaves a light trail (a tapered shape fading towards the eye, plus two thin speed lines). The stopwatch and the whistle get a soft light behind them.
- Removed: the silk ribbons, trophy, medal, racket, pin, jersey, scoreboard and the other pieces of the previous layout. That layout still exists: `node scripts/design/fundal-arena.mjs --ref`.
- No icon touches the text, the photo cards, the gallery dots or the header (the generator warns otherwise; the checks use the measured boxes `FIB_ZONES_WIDE` / `FIB_ZONES_PHONE`).
- New options: `--dry` (do not write the CSS), `--debug` (with `--svg`: an overlay with numbered positions on the spiral, to place icons).
- `design-background.css?v=32`; SEO pages regenerated. Checked at 1440×900, 1920×1080 and 390×844. Restore tag: `design-before-fibonacci`.

## 2026-11-22 (30): Welcome-photo dots centred under the slider; pause button removed (done by Claude, at the owner's request)

Owner: "the dots under the slider where the sports move are not centred, and remove the pause button for the transition".

- `css/home-layout.css`: `.welcome-gallery-controls` uses `justify-content: center` (was `flex-end`). The photo is centred in its full-width frame, so the dots now sit under the middle of the photo.
- The pause button (`[data-gallery-toggle]`) is gone from `index.html`, and `js/home-gallery.js` no longer has a pause state. The rotation still stops while the visitor focuses the booking link, while a menu or dialog is open, while the tab is hidden, and with "reduce motion".
- `home-layout.css?v=29`, `home-gallery.js?v=8`; SEO pages regenerated.

## 2026-11-22 (29): Left column back at the left edge; phone whistle and stopwatch a little further left (done by Claude, at the owner's request)

Owner: "more to the left, you placed them badly; on the phone too, a bit more to the left".

- **Desktop:** the left column (reference pieces and `LEFT_EXTRA`) is glued to the left edge again (`xMinYMid`), at x≈64–70. The middle and right columns stay centred with the content.
- **Phone:** the whistle (x 246) and the stopwatch (x 344) moved left, just after the "Descoperă sporturile" link, without touching it.
- `design-background.css?v=31`; SEO pages regenerated. Checked at 1920×1080 and 390×844.

## 2026-11-22 (28): Desktop side pieces centred in the free margins; phone whistle and stopwatch further left (done by Claude, at the owner's request)

Owner: "put them more to the left on the phone; on desktop put them more to the centre".

- **Desktop:** all wide groups use `xMidYMid` (they used to be glued to the screen edges). The composition is now centred with the page content, so the side columns sit in the middle of the free side margins on every width: at 1920 they are well away from the screen edge, and at 1440, where the margin is narrow, they stay as far from the text as they can. The left extras moved to x≈96–100 accordingly.
- **Phone:** the whistle and the stopwatch moved left, right after the "Descoperă sporturile" link (x 262 and 372).
- `design-background.css?v=30`; SEO pages regenerated. Checked at 1440×900, 1920×1080 and 390×844.

## 2026-11-22 (27): Whistle and stopwatch on the phone too (done by Claude, at the owner's request)

Owner: "but you didn't put the stopwatch or the whistle" (they were on desktop only).

- `PHONE_EXTRA` in `scripts/design/fundal-arena.mjs`: a whistle and a stopwatch in the free spot right of the "Descoperă sporturile" link, below the jersey. They are placed first (`takenPhone`), so the reference pieces make room. On the phone the left side is all text, so this is the closest free spot.
- Desktop whistle a bit larger (88).
- `design-background.css?v=29`; SEO pages regenerated. Checked at 390×844 and 1440×900.

## 2026-11-22 (26): Bottom of the screen fades into the page colour; more pieces on the left (done by Claude, at the owner's request)

Owner: "it is not a black bar, it is a change of contrast; can't we make it the same colour?" and "add a whistle, a stopwatch etc. on the left".

- **Contrast at the bottom:** the background layer (glows + grain + icons) met the flat page / browser-bar colour at the bottom of the screen. A new top background layer on `.home-shell::after` (desktop and portrait) is a long eased gradient from transparent at 60% to exactly `#011012` at 100%, so the bottom edge is the same colour as what the phone shows below / around it.
- **Left side (desktop):** `LEFT_EXTRA` in `scripts/design/fundal-arena.mjs` adds a whistle (top), a volleyball, a medal and a trophy on the left edge. Together with the reference stopwatch they make an even column. They are placed first, so the reference pieces make room for them (`takenWide`).
- `design-background.css?v=28`; SEO pages regenerated. Checked at 1440×900, 1920×1080 and the phone page bottom.

## 2026-11-22 (25): No bounce strip at the bottom; icons laid out like the reference with no overlaps (done by Claude, at the owner's request)

Owner: "at the very bottom when I scroll there is an ugly bar; the icons are not placed nicely at all; look at the reference picture and place them that way".

- **Bar at the bottom while scrolling:** phones rubber-band / stretch the page at its end, and the pull showed a flat strip under the footer. `overscroll-behavior-y: none` on `html` and `body.pagina-publica` stops that pull. `theme-color` in `index.html` was still the old forest green `#101a14` (the colour phones use for their browser bars); it is now the page base `#011012`. The SEO pages were regenerated, so they carry the new value too.
- **Icons:** they follow the reference photo again (`REF` / `REF_RIBBONS`): a zigzag of big pieces, light ribbons sweeping between them, small marks in the gaps. `cleanRef()` adds two rules: a piece that would sit behind the text, the photo card, the steps row, the gallery dots, the header or the footer text is left out (no more dimmed icons under the text), and pieces never touch each other.
  - **Desktop:** the reference column drawn three times (left / centre / right), each showing a different stretch of it (top / middle / bottom), at 0.78 size.
  - **Phone:** the whole column across the width, as in the photo, with the same rules.
- `design-background.css?v=27`; SEO pages regenerated. Checked at 1440×900, 1920×1080 and 390×844 (top and bottom of the page).

## 2026-11-22 (24): Icons arranged in small stories, nothing overlaps or is cut; title 15% smaller (done by Claude, at the owner's request)

Owner: "title 15% smaller but still bigger than the text; the icons still overlap; give them a meaning, not random, it looks rather ugly"; then "extend it downward too, it looks ugly that it gets cut".

- **Title:** `clamp(36px, 3.6vw, 53px)` (phone `clamp(29px, 8.5vw, 36px)`), still above the tagline (max 28px).
- **Desktop** (the reference layout is no longer used for wide screens): every piece sits in a free area, never behind the text or the photo card, and each group tells a small story:
  - left column (`xMinYMid`): basketball shot into the hoop on a dashed arc, then volleyball, medal and trophy at even spacing;
  - right column (`xMaxYMid`): stopwatch, the racket with the tennis ball and its light trail, the whistle, the location pin, and the soccer ball with a trail that fades in from the left and stays fully on screen (it used to run off the bottom edge);
  - top band: the scoreboard and a few small marks; bottom band: the booking path jersey, calendar, pin and stopwatch, linked by dashed arcs.
  - Checked at 1440×900 and 1920×1080: no overlaps, nothing cut.
- **Phone:** top as before (basketball with trail, racket). The bottom row (soccer ball, stopwatch, trophy) moved down, so it sits between the last box and the footer text instead of being cut by the box.
- `design-background.css?v=26`; SEO pages regenerated.

## 2026-11-22 (23): "SPOTIVITY" bigger than the tagline (done by Claude, at the owner's request)

Owner: "make the text a bit smaller and Spotivity bigger, the title should be bigger than the tagline".

- Blue uppercase title: `clamp(42px, 4.2vw, 62px)`, weight 750, letter spacing .05em (phone `clamp(34px, 10vw, 42px)`).
- White tagline: `clamp(22px, 1.9vw, 28px)`, weight 600 (phone `clamp(19px, 5.2vw, 22px)`).
- `design-background.css?v=25`; SEO pages regenerated. Checked at 1440×900 and 390×844.

## 2026-11-22 (22): Title back to the blue label style; no darkening at the bottom; fewer, tidier icons on the phone (done by Claude, at the owner's request)

Owner: "the title is too big, make it like before in blue but a bit bigger; the picture still has the black bar; too many icons on the phone, make the arrangement nicer".

- **Title:** "Spotivity" (the h1) is back in the blue label style it had before (11): `--design-blue`, uppercase, letter spacing .16em, but larger: `clamp(17px, 1.35vw, 21px)` (was 12px; phone 15px, was 10px). The tagline is the white headline: `clamp(32px, 3.1vw, 46px)`, weight 650 (phone `clamp(28px, 7.6vw, 34px)`).
- **Black bar:** the darkening at the bottom of the picture is gone. `bottomFade` from (20) was removed, and the vignette is now sides-only (a linear left/right gradient, nothing at the top or bottom edge), so on a real phone, where the toolbar hides part of the 100lvh layer, no darker band shows near the bottom.
- **Phone:** its own calm layout instead of the full reference column. At the top: the basketball with its light trail right of the title, the racket right of the green button, and a few small marks. At the bottom (seen between sections while scrolling): two staggered rows, soccer ball / stopwatch / trophy, then whistle / volleyball, kept clear of the footer text. 7 icons instead of 16.
- **Desktop:** the top-left soccer ball moved left and got smaller (`REF` 62,62 at 1.5), so it no longer touches the label.
- `design-background.css?v=24`; SEO pages regenerated. Checked at 1440×900 and 390×844 (top, bottom of the page).

## 2026-11-22 (21): Smaller "Spotivity" title (done by Claude, at the owner's request)

Owner: "you made Spotivity too big; same style as before but a bit smaller, it is exaggerated now".

- `css/design-background.css`, home title block: the brand title went from `clamp(64px, 7vw, 104px)` to `clamp(50px, 5.2vw, 78px)`; phones (≤767px) from `clamp(52px, 15vw, 72px)` to `clamp(42px, 12vw, 56px)`. Same weight, letter spacing and colour; the tagline is unchanged.
- `design-background.css?v=23`; SEO pages regenerated.

## 2026-11-22 (20): No dark band at the bottom of the phone page (done by Claude, at the owner's request)

Owner: "the line at the bottom on the phone is back".

- **Cause:** the footer gradient from (14) ended in a solid band of the base colour `#011012`. Over the now brighter background (bottom glow and bright icons since (18)/(19)), that band read as a dark strip at the very bottom.
- **Fix:** the footer is fully transparent (`css/design-background.css`). Instead, the background picture fades softly into the base colour along its own bottom edge (`bottomFade` in `layout()`, from 80% to 100% of the height), so whatever a phone shows below the page (overscroll, toolbar area) matches it with no edge. The phone's bottom-left glow moved up and was softened.
- `design-background.css?v=22`; SEO pages regenerated. Checked at the bottom of the page and while scrolling at 390×844.

## 2026-11-22 (19): Reference layout spread evenly and centred on desktop; softening only right behind text (done by Claude, at the owner's request)

Owner: "on desktop it looks ugly; on the phone it is better but you can do better; on desktop centre them a bit more".

- **Desktop:** the photo's layout now fills the whole screen evenly instead of hugging the edges. Its top half fills the left half (`WL`: x×1.42, y×1.03, from below the header) and its bottom half fills the right half (`WR`). Only pieces right behind the text block or the photo card are softened (`behindWide` zones, opacity 0.2); everything else is at full strength. The middle extras (scoreboard, hoop, pin group) were removed because the layout now covers the middle.
- **Phone:** the same per-piece rule (`behindPhone`): pieces at the edges stay bright, those right behind the text block are softened (0.35). The drawing starts a little lower (`235 + y×0.585`), so it clears the header.
- `zoned()` splits a reference half into a clear group and a softened group. `design-background.css?v=21`; SEO pages regenerated. Checked at 1440×900, 1920×1080 and 390×844.

## 2026-11-22 (18): Arena icons laid out like the owner's reference photo (done by Claude, at the owner's request)

Owner: "not good, you cut the icons down drastically; look at the example I sent and lay them out the same way, but with your icons; the ones from the previous push look good".

- `REF` / `REF_RIBBONS` in `scripts/design/fundal-arena.mjs` hold the positions measured from `Desktop\Spotivity\FundalFinal.jpeg` (547×1600, taken from the old `fundal-final.mjs`): 16 icons, the small marks (dots, rings, crosses, plus signs) and the 10 light ribbons. `refGroup()` maps them into a group and draws them with the 3D icons. The second trophy became the medal, the second whistle the pin and the second jersey the calendar, so the icon set from the previous push stays.
- **Desktop:** the photo's column is split in two. Its top half runs down the left edge (x×0.62), its bottom half down the right edge. The drawing starts below the two header bars. Pieces that reach in under the text or the photo card are softened (`dim: 0.32`). The scoreboard, the hoop shot and the pin from the previous push stay in the middle.
- **Phone:** the whole column across the full width, as in the photo, fitted into 547×1184 (upper half glued to the top, lower half to the bottom, scaled to fit), so nothing is cut. Softened (0.55 / 0.6) because the text covers the whole width.
- `decor()` draws the small marks; layout groups take a `decor` list. `design-background.css?v=20`; SEO pages regenerated. Checked at 1440×900, 1920×1080 and 390×844 (plus phone scroll).

## 2026-11-22 (17): Arena icons rearranged on a clear structure (done by Claude, at the owner's request)

Owner: "I like the icons but they are arranged very badly on the page, on both desktop and phone".

- **Desktop:** one column on each side margin (`xMinYMid` / `xMaxYMid` groups). Pieces sit every ~165 units with a gentle zigzag, and the big pieces are in opposite corners (basketball top left, soccer ball bottom right). The other pieces sit only in free areas: the scoreboard and the tennis ball with its trail in the top band, the jersey between the text and the photo, the hoop shot and the pin in the bottom band. The duplicate stopwatch, the whistle in the middle and the scattered calendar position are gone (the whistle and the calendar now sit in the side columns).
- **Phone:** the top screen only uses the free spots next to the text: the basketball with its trail right of the title, and the hoop with a small ball on a dashed shot right of the green button. Below the text there is one tidy row of three (stopwatch, trophy, racket), glued to the bottom edge, which shows between sections while scrolling. Nothing sits behind the "01/02/03" steps any more.
- `design-background.css?v=19`; SEO pages regenerated. Checked at 1440×900, 1920×1080 and 390×844 (plus phone scroll).

## 2026-11-22 (16): Arena objects glued to screen corners, never cut; phone layout redone with items in the middle (done by Claude, at the owner's request)

Owner: "great, it looks good, but at the bottom things get cut, and at the sides on the phone; I also want things in the middle, please redo it".

- **Why things were cut:** the picture was one fixed-ratio image (cover on desktop, full width on phones), so every screen shape cropped it differently.
- **New method (`layout()` in `scripts/design/fundal-arena.mjs`):** the SVG has no fixed size and is shown with `background-size: 100% 100%`. Inside it:
  - one `xMidYMid slice` layer holds the atmosphere (glows, light particles) and always fills the screen;
  - the objects sit in groups (`xMinYMin`, `xMidYMin`, `xMaxYMin`, `xMinYMax`, `xMidYMax`, `xMaxYMax`), each a nested `<svg preserveAspectRatio="<align> meet">`. A group is glued to its corner or edge and scaled down until it fits, so no object is ever cut, on any screen;
  - all groups share the same coordinates (1600×1000 wide, 600×1400 portrait), so it still reads as one composition. Ribbons travel with the ball they trail. A group can be softened with `dim`.
- **Phone layout redone:** a right column next to the text (basketball and trail, stopwatch, racket, medal, volleyball); in the middle a softened pin and tennis ball; at the bottom (glued to the bottom edge, ~90 units kept free for the browser bar) the jersey, calendar, soccer ball, a big stopwatch, the hoop shot, the whistle and the trophy. Checked at 390×844, 360×640 and 430×932, and in phone scroll.
- **Desktop:** same composition, now fully on screen (the basketball, soccer ball and stopwatch were partly cut before). Checked at 1440×900 and 1920×1080.
- CSS: both pictures `background-size: 180px 180px, 100% 100%`; the portrait-tablet `center 55%` rule is removed. `design-background.css?v=18`; SEO pages regenerated. The scroll measurement is unchanged (as smooth as with no background).

## 2026-11-22 (15): Arena without the pitch and floodlights; hoop shot, jersey, light particles; racket fully visible (done by Claude, at the owner's request)

Owner: "remove the pitch with the lighting, centre the tennis racket better, work a bit more on the design and play with the symbols". Asked to clarify: remove the whole pitch AND the floodlights.

- Removed from both scenes: the perspective pitch (lines, stripes, goals, nets, flags), the training cones, the light pool on the grass, the floodlight masts and the corner light beams. `scene()` now draws the pitch only if a `cam` is given, so `pitch()` stays in the script and can come back. The contact shadows under the soccer ball and the trophy are gone (no floor any more).
- **New:** a floating basketball `hoop` (backboard, target square, glowing rim, net) with a small basketball on a dashed flight path into it (`arcs`, desktop); the `jersey` with a lit 10 (desktop between the text and the photo, phone at the right edge); fine light particles (`sparkles`, fixed seed, dimmed behind the text); a soft glow low in the middle where the grass was.
- **Racket:** desktop `[1548, 338]`, rotation 16, so the whole racket is on screen (it was cut by the right edge). On the phone it moved to the right edge next to the green button (it sat behind "01 Alegi terenul"). The medal was dropped on the phone to keep that edge calm.
- `design-background.css?v=17`; SEO pages regenerated. Checked on the real page at 1440×900, 1920×1080, 768×1024 and 390×844, plus phone scroll positions.

## 2026-11-22 (14): Footer melts into the background; floodlights, location pin, LED scoreboard, booking calendar, racket, medal (done by Claude, at the owner's request)

Owner: "at the very bottom on the phone there is a black line, get rid of it; I want more of those graphics, be inventive".

- **Black line at the bottom:** it was the footer, an opaque dark band (`--design-bar`) with a 1px line on top that cut the background off. In `css/design-background.css` (new block before the home title block) the footer is now a transparent-to-base gradient with no line. Its last colour is the page base `#011012`, so the iOS overscroll area below it matches too.
- **New objects** (`Object.assign(objects, ...)` in `scripts/design/fundal-arena.mjs`), all in the back-lit 3D style:
  - `floodlight`: lattice mast on the horizon, lamp head, glow and a soft light cone onto the pitch;
  - `pin`: location pin hovering over the grass with pulse rings (the "spot" of Spotivity);
  - `scoreboard`: hanging board with real seven-segment LED digits (lit segments glow, unlit ones stay as faint ghosts), showing 2:1;
  - `calendar`: booking card with one day ticked;
  - `racket` (strings clipped to the head, wrapped grip) and `medal` on a ribbon;
  - `jersey` with a lit 10 is also available, but not placed yet.
- New gradients: `lampBeam`, `lampGlow`, `pinPool`. Still no SVG filters.
- Placement was checked on the real page at 1440×900, 1920×1080 and 390×844 (nothing behind the title, buttons or the steps row). `design-background.css?v=16`; SEO pages regenerated.

## 2026-11-22 (13): Arena: scroll fix, stopwatches, whistle, trophy, cones, goals and corner flags (done by Claude, at the owner's request)

Owner: "the idea is good but make it much better; there are bugs when I scroll; add the stopwatches and the whistle and a few more things in the same artwork".

- **Scroll fix** (`css/design-background.css`, Arena block): the fixed layer is now `inset: 0 0 auto 0; height: 100lvh` (fallback `100vh`), so it no longer resizes when a phone's address bar slides in or out (each resize re-rasterised the whole picture: stutter or a jump). It is also promoted to its own GPU layer (`transform: translateZ(0)`, `will-change: transform`, `contain: strict`).
- **No SVG filters left** in the generator (the Gaussian blurs on beams and out-of-focus balls were the expensive part of every re-raster). Beams are now three nested gradient cones; balls are sharp.
- Measured in Edge (phone emulation, CPU slowed 4x): scrolling with the background is as smooth as with no background at all. The rare ~120 ms frames that remain also happen without it, so they come from the rest of the page.
- **New objects** in the same back-lit 3D style (`objects` in `scripts/design/fundal-arena.mjs`): a stopwatch (crown, pushers, rim-lit case, dial with 60 ticks, sub-dial, glowing hand, glass sheen), a whistle with a lanyard cord and sound waves, a trophy with a glowing star, and training cones standing on the pitch in perspective. The pitch now also has goals with nets and corner flags.
- Placement: desktop has a big stopwatch at the left edge, a small one top right, the whistle above the photo card, the trophy bottom left and a cone slalom near the centre circle. Phone has the stopwatches at the edges and the whistle, trophy and cones low on the right.
- Cones are placed by screen position (`cones: [[x, y], ...]`, converted to the grass by `unproject`). `design-background.css?v=15`; SEO pages regenerated.
- **Revert:** `git revert` this commit then `node scripts/generate-seo-pages.mjs`; tag `design-before-arena` = before Arena.

## 2026-11-22 (12): "Arena" background replaces "Fundal Final" (done by Claude, at the owner's request)

Owner: "still looks clumsy and copied; make it authentic, beautiful, eye-catching and well made". The old background was a repeated stock-style icon wallpaper (whistles, trophies, jerseys, dots) that also sat behind the hero text.

- **New generator** `scripts/design/fundal-arena.mjs` (the old `fundal-final.mjs` is removed; it is in git history). It writes `--design-bg-arena` (wide), `--design-bg-arena-phone` (portrait) and `--design-bg-grain` in `css/design-background.css`. Never edit those lines by hand; change the scene configs at the end of the script and re-run it.
- **One composed scene per screen shape** instead of a tile, because the layer is `position: fixed` (only one screen of it is ever seen):
  - a football pitch in perspective (real dimensions: halfway line, centre circle, boxes, arcs, spots, mowing stripes), fading into the dark towards the horizon, with a floodlight pool;
  - 3D balls (projected spheres): opaque dark body, seams, form shadow, a bright top rim light and a sheen; the soccer ball sits on the pitch with a contact shadow, the volleyball is slightly out of focus;
  - light trails: twisted "silk" bands (filled sheet + strands + a lit crest + a halo). On desktop the main trail ends under the tennis ball, on phones under the basketball, so they read as balls in flight;
  - soft floodlight glows and beams, an edge vignette, and a calm zone (mask) that dims the trails behind the hero text;
  - a 180px grain tile on top removes banding in the dark gradients.
- **CSS** (block "2026-11-22 (2): Arena", replacing the "Fundal Final" block): wide screens `background-size: cover`; portrait screens and ≤640px use the tall picture full width from the top (no jump when the phone address bar hides); portrait tablets (aspect ≥ 3/5) show its middle (`center 55%`).
- The unused old art variables (`--design-bg-left/right/scatter/final/final-phone`) are removed; the two old rules that used them now say `none`. The background now weighs ~87 KB instead of ~140 KB.
- `design-background.css?v=14`; SEO pages regenerated. Checked with screenshots at 1440×900, 1920×1080, 768×1024 and 390×844.
- **Revert:** `git revert` this commit then `node scripts/generate-seo-pages.mjs`, or restore from tag `design-before-arena`.

## 2026-11-22 (11): Home title is the brand "Spotivity", with a tagline (done by Claude, at the owner's request)

- `index.html`: the eyebrow span was removed. The h1 is now `<h1 id="home-intro-title" class="welcome-brand">Spotivity</h1>`, with no i18n key because the brand never changes. It is followed by `<p class="welcome-tagline" data-i18n="home_welcome_tagline">`.
- `js/home.js`: `home_intro_title` and `home_welcome_eyebrow` were removed, and `home_welcome_tagline` was added in RO/HU/EN.
- `css/design-background.css`: a new block, "2026-11-22: home title", before `@media print`:
  - brand: `clamp(64px, 7vw, 104px)` (phones `clamp(52px, 15vw, 72px)`), weight 750;
  - tagline: `clamp(22px, 2.3vw, 30px)`, colour `#E8F1EE`.
- Tests: `seo-schema-browser` (h1 = Spotivity in every language, tagline per language) and `public-resilience-browser`.
- Versions: `design-background.css?v=13` and `home.js?v=11`. The SEO pages were regenerated.

## 2026-11-22 (10): Better whistle, no touching balls on desktop (done by Claude, at the owner's request)

- `whistle()` is redrawn after the reference: a curved body with a top-face ridge, a boxy mouthpiece end, a round chamber hooking back under itself, two grip lines and three rays. Placement scale is 1.15, rotation -22.
- **Wide panel:** the columns are now `COL_GAP = 40` apart (`PITCH = W + COL_GAP`). The overlap score is squared, and the shift search runs over 420–1180. The big volleyball moved to x=40 at scale 1.92. Result: shift 624, no two pieces touch across a join. The script prints a warning if they ever do.
- CSS: the desktop background-size is 1240px and the tablet size is 1070px, so the drawing keeps the same scale with the wider panel.

## 2026-11-22 (9): Line art closer to the reference photo (done by Claude, at the owner's request)

- **The balls are real 3D spheres** in `scripts/design/fundal-final.mjs`. Their seams are 3D curves, rotated (`rotator(yaw, pitch, roll)`) and projected, and only the front half is drawn (`frontPath`):
  - soccer: a true truncated icosahedron. Pentagons are filled with the `pentFill` gradient, brighter where they face the light (upper left), and pinned to the outline at the rim;
  - basketball: two perpendicular great circles plus two side seams (small circles at x = ±0.62);
  - volleyball: the cube layout, 6 faces with 3 strips each, neighbours at right angles. The two volleyballs use different angles.
- **Other icons redrawn after the photo:**
  - whistle: 3/4 view, with the mouthpiece end face, the underside and sound rays;
  - stopwatch: double ring, crown, two side buttons, one hand;
  - trophy: a slim stem flaring into a trapezoid base;
  - racket: a 7x9 string grid and a banded grip.
- **Ribbons are brighter:** `GLOW` `#14a07e`, a fuller crescent fill (.55) and stronger edge strokes. `ICON_OPACITY` went from 0.27 to 0.30.
- **Fixed:** the racket strings and the stopwatch ticks set an absolute `stroke-opacity`, which made them brighter than the rest. The strings are now `ICON_OPACITY * 0.8`, and the ticks are gone.
- Each tile is ~55 KB (it was ~29 KB). `<link>` went to `?v=11` and the SEO pages were regenerated.
- **Revert only this step:** `git revert` the commit "Design: 3D balls and redrawn line art", then run `node scripts/design/fundal-final.mjs` and `node scripts/generate-seo-pages.mjs`.

## 2026-11-21 (8): Fundal Final fixed again, cleaner line art (done by Claude, at the owner's request)

- **Fixed again:** the owner wants the background to stay still while the content scrolls over it. The `position: absolute` override was removed, so `.home-shell::after` is `position: fixed` again, as it was originally.
- **Icons redrawn** in `scripts/design/fundal-final.mjs` with clean geometry, one stroke weight and true symmetry:
  - soccer ball: a real pentagon/hexagon layout with filled pentagons;
  - basketball: seams are proper curves;
  - volleyball: three seams 120 deg apart, each with a parallel panel line;
  - trophy: a smooth bowl, a two-step base and a proper 5-point star;
  - whistle: the body joins the mouthpiece, with a slot and an attached ring;
  - stopwatch: 12 ticks and a crown;
  - jersey: a collar, sleeve cuffs and a cleaner "10";
  - racket: tidier strings and a wrapped handle.
  - Whistles and the top trophy are slightly bigger, as in the photo.
- `<link>` went to `?v=10` and the SEO pages were regenerated.
- **Check sheet:** `node scripts/design/fundal-final.mjs --sheet out.svg` draws every icon large.

## 2026-11-21 (7): "Fundal Final" background from the owner (done by Claude, at the owner's request)

- **Reference:** `Desktop\Spotivity\FundalFinal.jpeg` (547x1600): near-black green base `#011012`, emerald light ribbons, and sport line art (balls, trophies, whistles, stopwatch, jersey "10", racket, plus/x/circle marks, dot grids).
- **Not used as a photo:** at 547 px wide it would be stretched about 3.5x on desktop and look blurry. It was redrawn 1:1 as a vector tile by `scripts/design/fundal-final.mjs`. That script writes two base64 SVG data URIs into `design-background.css`:
  - `--design-bg-final` (wide screens): it wraps on all four edges, so tiles join seamlessly side by side;
  - `--design-bg-final-phone` (phones): it wraps only top and bottom, and one tile spans the width exactly like the photo.
  - They are base64 because the gradients use `url(#id)` internally, which the public build scanner reads as a file reference.
- **It scrolls with the page:** `.home-shell::after` changed from `position: fixed` to `absolute`, so the drawing moves with the content. The shell is already `position: relative`.
- **Wide screens:** a double panel (2 x 547 wide). The right half is the same drawing moved down (the script picks the shift with the least overlap at the joins, currently 656 px), so the repeats never form identical rows. It is drawn once and placed with `<use>`, so it is no bigger than the phone version.
- **Sizes:** desktop panel 1160 px wide, tablet 1000 px, phones 100% of the width.
- **Override block:** new section "2026-11-21" at the end of `design-background.css`. The old layer variables are left in place but no longer shown. `<link>` went to `?v=9` and the SEO pages were regenerated. All 92 tests pass.
- **Revert only this step:** delete the "2026-11-21" block and the two `--design-bg-final*` variables, or `git revert` the commit "Design: Fundal Final background", then run `node scripts/generate-seo-pages.mjs`.

## 2026-11-20 (6): Legal pages and base initials circles in the new palette

- **New file `Idee Site/css/design-legal.css`:** the legal pages (`termeni.html`, `confidentialitate.html`, `cookies.html`) now use the same palette:
  - background `#031817`, white headings, light grey-green text, green links `#22C55E`;
  - `#1F3A3D` borders on the header, tables and the bottom nav;
  - the "[de completat]" placeholders are highlighted in light blue.
- **Existing files edited:**
  - each of the three legal pages got one `<link rel="stylesheet" href="css/design-legal.css?v=1">` line, right after `legal.css`;
  - `scripts/public-files.json` got one line, `"css/design-legal.css"`.
- **Initials circles:** the base initials circles ("BB", "S") on public pages now have a dark-teal fill, a `#1F3A3D` border and light-blue letters `#38BDF8`. This is section "(6)" in `design-background.css`; the `<link>` went to `?v=6` and the SEO pages were regenerated.
- **Revert only this step:** `git revert` the commit "Design: legal pages and base initials", then run `node scripts/generate-seo-pages.mjs`.

## 2026-11-20 (5): Colour palette from the owner

All changes are in `Idee Site/css/design-background.css` (section "(5)"). The `<link>` went to `?v=5` and the SEO pages were regenerated. Public pages only: admin pages, status colours (errors, confirmations) and the legal pages (`termeni`/`confidentialitate`/`cookies`, which don't load this file) are unchanged.

- **Background:** `#031817`. The base gradient, html background, header/city bar and mobile menu are now in this tone.
- **Main action, green `#22C55E` (hover `#4ADE80`, dark text `#052e16`):**
  - all buttons: welcome "Rezervă un teren", gallery and sport-card buttons, "Vezi bazele sportive", the club sign-up button, booking buttons, the active login tab, and the profile editor buttons;
  - links, "Descoperă sporturile", the share button, gallery dots, nav hover, and focus rings.
- **Labels and numbers, light blue `#38BDF8`:** the welcome eyebrow, steps 01/02/03, the club eyebrow, city and price on cards, and entity eyebrows.
- **Text:**
  - headings are white: the home title, sport titles, section titles, dialog titles, and SEO page headings;
  - body text is light grey-green `#C9DAD5`. Nav and menu text is `#E8F1EE`.
- **Surfaces:**
  - fields, header, city bar, footer, cards, dialogs, the club box and the photo cards keep their dark-teal fill and now have thin `#1F3A3D` borders (they were gold);
  - the shared theme variables (`--spotivity-gold*`, `--spotivity-cream`, `--spotivity-muted`) are re-pointed inside `.pagina-publica` only.
- **Revert only this step:** `git revert` the commit "Design: owner colour palette", then run `node scripts/generate-seo-pages.mjs`.

## 2026-11-20 (4): Sport photos as framed landscape cards (no blur)

Asked by the owner: no blur on the sport photos. They should look like the welcome gallery at the top: all landscape, same size, not zoomed in too much. All changes are in `Idee Site/css/design-background.css`. The `<link>` went to `?v=4` and the SEO pages were regenerated.

- **Removed:**
  - the edge masks (fades) and the teal veil behind the sport photos;
  - the earlier phone-only inset/fade block.
- **Photo cards:** each sport photo is now a card.
  - Frame: same 3:2 frame and width, `min(100% - 32px, 900px)`, with rounded corners (22px; 18px on phones) and the same thin gold border as the welcome photos.
  - Crop: `object-fit: cover` with no extra zoom (`transform: none`). Tenis is centred at `50% 80%` and Tenis de picior at `50% 32%`, because those two sources are portrait.
  - Title: the title and button sit at the top of the card on a light shade, as in the gallery. On phones the title is 28–36px so it fits.
  - Spacing: the court cards below start 20px under the photo; they used to overlap it by 28px.
- **Revert only this step:** `git revert` the commit "Design: sport photos as framed landscape cards", then run `node scripts/generate-seo-pages.mjs`.

## 2026-11-20 (3): One teal colour everywhere, smoother photo fades on mobile

Asked by the owner: mobile looked worse than desktop (mixed green/blue/brown shades, hard photo edges). All changes are in `Idee Site/css/design-background.css`. The `<link>` went to `?v=3` and the SEO pages were regenerated.

- **Base background:** now almost flat (`#04201f` to `#041c1b` to `#031a19`). The coloured radial glows that created patches are gone.
- **Same tone everywhere on public pages:**
  - city bar, header, mobile menu, footer, city select, search field, court and base cards, the club sign-up box and its dialog, and the welcome photo caption shade now use that teal tone;
  - before, they used olive-green `#142219`/`#1b2d20`/`#203226` or brown `#242017`/`#1b1812`;
  - gold accents (buttons, borders, text) are unchanged, and admin pages are not affected.
- **Photo fades:**
  - the photo-edge masks now use eased (S-curve) stops, so there is no visible line where a fade starts or ends;
  - the veil behind each photo is exactly the background tone, with eased stops;
  - phones and tablets (≤1023px) get the desktop look: the photo is slightly inset, side fades are 36–72px (were 24px) and the bottom fade is longer.
- **Revert only this step:** `git revert` the commit "Design: one teal colour everywhere ...", then run `node scripts/generate-seo-pages.mjs`.

## 2026-11-20 (2): Smooth scrolling, photo edges, landscape welcome photos

All of this is in `Idee Site/css/design-background.css` (new section at the end). No other CSS file was edited. The `<link>` went from `?v=1` to `?v=2` in `index.html`, and the SEO pages were regenerated (that version number is the only change in them).

- **Scroll stutter:**
  - the illustration layer is now `position: fixed`, so it is no longer repainted on every scroll;
  - the `backdrop-filter: blur(16px)` on the sport-photo edges (mobile) is switched off (`.home-hero-art::before { content: none }`). Re-blurring on every scrolled frame is what made phones stutter.
- **"Background first, photo later":**
  - the sport sections were kept at `opacity: 0` until scrolled into view and then faded in over 0.8s;
  - `.home-section-pending` is now overridden to `opacity: 1; transform: none`, so the photos appear immediately (the JS in `home-motion.js` is untouched).
- **Photo edges show the new background:**
  - the forest-green overlay (`.home-hero-art::after`) and the section/art backgrounds `#101a14` are made transparent;
  - each sport photo now fades to transparent with a CSS `mask-image` (same edge sizes as before: `--home-edge-top/bottom`, `--home-side-fade`);
  - a soft dark-teal radial veil behind each photo softens the line art around it and fills the space while the photo downloads on a slow connection. A real blur of the illustrations would bring the stutter back, so it was not used.
- **Welcome gallery (the auto-sliding photos):**
  - every photo uses the same 3:2 landscape frame with `object-fit: cover`, so photos are cropped, never squashed;
  - Tenis is centred at `50% 82%` and Tenis de picior at `50% 30%` (portrait sources);
  - on mobile the frame hugs the card (no empty space above or below).
- **Low bandwidth:**
  - the heavy photos were already well-compressed WebP/AVIF. Re-encoding saved only 3–4% at a quality cost, so they were not changed;
  - the large PNG icons are not loaded on the home page.
- **Revert only this step:** `git revert <commit "Design: smooth scroll, photo edges ...">`, then run `node scripts/generate-seo-pages.mjs`.

## 2026-11-20 18:07: Premium dark sports background (teal / emerald)

**Files created**
- `Idee Site/css/design-background.css`: the whole background (about 17 KB). It holds:
  - a fixed gradient (`#031817` to `#041c1b` to dark teal) with soft emerald glows (`.home-shell::before`, `z-index: -2`);
  - teal/emerald line art (footballs, basketballs, tennis balls, volleyballs, a number 10 jersey, stopwatches, trophies, court markings, crosses, dots, curves) at 6–20% opacity with a soft double-outline glow. It lives in `.home-shell::after` (`z-index: -1`, `pointer-events: none`) and scrolls with the whole page;
  - large elements sit at the left and right edges and are partly cut off by the screen. The centre only gets tiny marks, so text stays readable;
  - tablet (≤1024px) uses smaller illustrations. Mobile (≤640px) shows edge strips only, smaller and fainter.
  - The SVGs are inlined as `data:` URIs because the public build (`scripts/build-public.mjs`) only ships raster images from `assets/imagini/`, and the CSP already allows `img-src data:`. So there is no `assets/bg/` folder.
- `DESIGN_CHANGES.md`: this file.

**Existing files edited (approved by the owner)**
- `Idee Site/index.html`: one line added before `</head>`: `<link rel="stylesheet" href="css/design-background.css?v=1">`.
- `scripts/public-files.json`: one line, `"css/design-background.css"` (without it the public build refuses the page).
- The 22 generated SEO pages (`Idee Site/terenuri/**`, `teren/**`, `baze-sportive/**`) were regenerated with `node scripts/generate-seo-pages.mjs`. Each one gained only the same `<link>` line.

**Existing background**: the old background was a flat forest green/black (`#101a14` / `#000` in `home-layout.css`, `home.css`, `theme.css`). Those files were NOT edited. The new file loads last and only makes `.home-shell` and `.home-main` transparent so the new layers show through. Header, footer, cards, buttons, and the sport hero photos (which still fade into `#101a14`) are unchanged.

**How to revert**
1. Delete `Idee Site/css/design-background.css`.
2. Remove the `design-background.css` `<link>` line from `Idee Site/index.html`.
3. Remove `"css/design-background.css",` from `scripts/public-files.json`.
4. Run `node scripts/generate-seo-pages.mjs` (it removes the line from the generated pages).
Or revert the design commit itself: `git revert <commit "Design: premium dark sports background">`.
