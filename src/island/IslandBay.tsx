import { memo, useId } from 'react';

/** Local artwork. Use instance-specific fragment IDs even during view transitions. */
export const IslandBay = memo(function IslandBay() {
  const id = useId();
  return (
    <div className="island-bay" aria-hidden="true">
      <svg viewBox="0 0 630 180" preserveAspectRatio="xMaxYMax slice" className="island-bay-art" aria-hidden="true">
        <defs>
          <linearGradient id={`${id}-air`} x2="0" y2="1">
            <stop stopColor="var(--is-air)"/>
            <stop offset=".74" stopColor="var(--is-horizon)"/>
          </linearGradient>
          <linearGradient id={`${id}-tide`} x2="0" y2="1">
            <stop stopColor="var(--is-water)"/>
            <stop offset="1" stopColor="var(--is-surf)"/>
          </linearGradient>
          <g id={`${id}-fir`}>
            <path d="M-3 0v-26h6V0" fill="#876738"/>
            <path d="M-1-72Q1-77 4-70L19-45Q22-40 13-42L26-26Q28-21 17-23L30-9Q32-3 1-6Q-31-2-27-10L-16-23Q-27-21-23-27L-12-42Q-22-40-17-48Z" fill="var(--is-fir)"/>
            <path d="M0-72Q2-75 4-70L19-45Q22-40 13-42L26-26Q28-21 17-23L30-9Q32-3 1-6L5-12L0-22L8-25L-1-41L5-42Z" fill="var(--is-pine)"/>
            <path d="M-11-31l4 3 3-4m-9 17 3 2 3-4M-6-48l3-3" fill="none" stroke="#fff4b0" opacity=".54" strokeWidth="2.4" strokeLinecap="round"/>
          </g>
          <g id={`${id}-fluff`} fill="var(--is-cloud)">
            <path d="M0 0Q-7-9 10-9C10-23 25-25 32-19C41-42 71-34 69-13Q83-15 84-7Q99-7 96 0Z"/>
          </g>
          <g id={`${id}-blossom`}>
            <path d="M0-4V4M-4 0H4" stroke="#fffdda" strokeWidth="5" strokeLinecap="round"/>
            <circle r="2.9" fill="#ffc050"/>
          </g>
        </defs>
        <rect width="630" height="180" fill={`url(#${id}-air)`}/>
        <g className="island-sun">
          <circle cx="303" cy="48" r="35" fill="#fff9cc" opacity=".46"/>
          <circle cx="303" cy="48" r="26" fill="#ffda79"/>
        </g>
        <g className="island-moon">
          <path fill="#ffe6a5" d="M310 22a27 27 0 1 0 22 40q-38 3-22-40"/>
          <path fill="none" stroke="#ffefbf" strokeWidth="3" strokeLinecap="round" d="M234 17v8m-4-4h8m126 16v7m-3-4h6m195-21v9m-4-5h8m-338 20h1m191-21h1m90 24h1m-172-30h1"/>
        </g>
        <g className="island-clouds">
          <use href={`#${id}-fluff`} transform="translate(185 70) scale(1.1)"/>
          <use href={`#${id}-fluff`} transform="translate(528 55) scale(.9)"/>
          <use href={`#${id}-fluff`} transform="translate(370 65) scale(.58)"/>
        </g>
        <path d="M20 125Q117 27 194 94C255 68 271 98 305 101Q343 65 374 92Q411 42 491 92Q571 66 630 80V136H20" fill="var(--is-far)"/>
        <path d="M74 120Q160 65 211 101Q245 87 300 119Q420 69 483 110L630 74V143H74" fill="var(--is-near)"/>
        <rect y="117" width="630" height="64" fill={`url(#${id}-tide)`}/>
        <path className="island-waves" d="M165 122h169m11 0h16m-195 15h70m72-4h38m-139 19h64m17 8h105m-49 11h38m20-8h41m41-5h49m-61 12h69m-213-32h14m47 6h12m-111-17h32" stroke="#fcfff0" strokeWidth="3.4" strokeLinecap="round" opacity=".55"/>
        <g stroke="var(--is-bird)" strokeWidth="3" strokeLinecap="round" fill="none">
          <path d="M347 30q8-3 11 6 3-8 11-9m18 16q6-2 9 4 2-7 9-8m-158-8q5-1 9 4 3-5 8-6"/>
        </g>
        <g className="island-boat">
          <g transform="translate(282 138) rotate(-5)">
            <path d="M0 0V-40" stroke="#8b6844" strokeWidth="2.6" strokeLinecap="round"/>
            <path d="M-3-37L-22-7H-3Z" fill="#fffde0"/>
            <path d="M3-31L18-7H3Z" fill="#ffc65c"/>
            <path d="M-23-3H22L12 7H-13Z" fill="#cf6048"/>
            <path d="M-21-1H20" stroke="#ffbc71" strokeWidth="3"/>
          </g>
        </g>
        <path d="M335 143Q355 119 387 123Q459 89 517 106Q555 110 590 136Q597 151 507 151H397Q349 151 335 143Z" fill="#e1a65f"/>
        <path d="M333 139Q354 118 389 118Q445 86 519 103Q541 107 584 133Q586 140 557 141L390 145Z" fill="#ffe19a"/>
        <use href={`#${id}-fir`} transform="translate(398 120) scale(.77)"/>
        <use href={`#${id}-fir`} transform="translate(424 121) scale(.56)"/>
        <use href={`#${id}-fir`} transform="translate(536 120) scale(1.15)"/>
        <use href={`#${id}-fir`} transform="translate(568 126) scale(.79)"/>
        <path d="M348 131Q358 114 393 115Q430 92 484 104Q500 84 519 107Q530 95 543 112Q561 110 580 130L543 136H370Z" fill="var(--is-grass)"/>
        <g transform="translate(471 119)" strokeLinejoin="round">
          <path d="M-26 1L-15-75H15L26 1" fill="#fff5cf"/>
          <path d="M3-75L9 0H26L15-75" fill="#e9d6ab"/>
          <path d="M-17-61H17L20-42H-20ZM-23-25H23L26-7H-26Z" fill="#e76745"/>
          <path d="M-27 2H28" stroke="#996046" strokeWidth="6" strokeLinecap="round"/>
          <path d="M-7 0V-11a7 7 0 0 1 14 0V0M-3-30v-5a3 3 0 0 1 6 0v5M-3-49v-5a3 3 0 0 1 6 0v5" fill="#315862"/>
          <path d="M0-97v-14" stroke="#874d31" strokeWidth="3"/>
          <circle cy="-109" r="3.5" fill="#ffc650"/>
          <path d="M-13-74v-20H13v20Z" fill="#ffdf7c" stroke="#654e40" strokeWidth="3.6"/>
          <path d="M-20-92L0-106L20-92Z" fill="#e56043" stroke="#bd563d" strokeWidth="2.5"/>
          <path d="M-5-91v16M5-91v16M-22-80H22M20-80V-72M-20-80V-72" fill="none" stroke="#78543c" strokeWidth="2.2"/>
          <path d="M-23-72H23" stroke="#90543c" strokeLinecap="round" strokeWidth="5.5"/>
          <path className="island-beam" d="M-12-86L-166-111V-50L-12-81" opacity=".37" fill="#ffde81"/>
        </g>
        <path d="M358 131q1-14 14-12 5-18 23-7 10-1 16 9 18-12 31 6h47q5-21 23-16 10-18 30 1 28-2 39 19z" fill="var(--is-bush)"/>
        <use href={`#${id}-blossom`} x="388" y="121"/>
        <use href={`#${id}-blossom`} x="523" y="119"/>
        <use href={`#${id}-blossom`} transform="translate(539 124) scale(.66)"/>
        <path d="M461 180Q504 159 567 148Q592 139 630 139V180Z" fill="var(--is-grass)"/>
        <use href={`#${id}-fir`} transform="translate(620 161) scale(1.48)"/>
        <path d="M492 180Q524 156 548 165Q556 147 572 155Q590 130 611 156Q629 139 638 148V180Z" fill="var(--is-bush)"/>
        <use href={`#${id}-blossom`} x="585" y="158"/>
        <use href={`#${id}-blossom`} x="604" y="169"/>
        <use href={`#${id}-blossom`} x="558" y="171"/>
      </svg>
      <div className="island-weather" />
    </div>
  );
});
