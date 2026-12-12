import { memo } from 'react';
import type { Sticker } from './sticker';

function Pine({ transform }: { transform: string }) {
  return (
    <g transform={transform}>
      <path d="M0-1v-20" stroke="#965f3c" strokeWidth="4"/>
      <path d="M0-36l12 18H7l10 12h-34l10-12h-5Z" fill="#379577" stroke="#379577" strokeWidth="2" strokeLinejoin="round"/>
      <path d="M0-36L-12-18h6L-17-6H0Z" fill="#79b455"/>
    </g>
  );
}

const icons = {
  cottage: (
    <>
      <path d="M10 46V28l16-15 16 15v18Z" fill="#ffefbe" stroke="#ae7142" strokeWidth="2.5"/>
      <path d="M37 11v12" stroke="#975942" strokeWidth="6"/>
      <path d="M5 30l21-20 21 20" stroke="#e56748" strokeWidth="7" fill="none" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="M21 46V34a5 5 0 0 1 10 0v12" fill="#996443"/>
      <circle cx="26" cy="23" r="3.5" fill="#e57b3d"/>
      <path d="M6 46H48" stroke="#63965e" strokeWidth="4" strokeLinecap="round"/>
    </>
  ),
  boat: (
    <>
      <path d="M26 41V7" stroke="#936341" strokeWidth="3" strokeLinecap="round"/>
      <path d="M23 12 6 34H23" fill="#fffdf0"/>
      <path d="M29 15 45 34H29" fill="#ec9b46"/>
      <path d="M4 37H47L38 47H12Z" fill="#bf6548"/>
      <path d="M6 46q5 4 10 0t10 0 10 0 10 0" stroke="#349fa1" strokeWidth="4" fill="none" strokeLinecap="round"/>
      <path d="M27 6l13 5-13 4Z" fill="#e56645"/>
    </>
  ),
  tent: (
    <>
      <path d="M4 44 23 13H33L49 44Z" fill="#ed9c3e" stroke="#c78241" strokeLinejoin="round" strokeWidth="2"/>
      <path d="M4 44 23 13 39 44Z" fill="#ffdc6e"/>
      <path d="M13 44 23 24 31 44Z" fill="#76493a"/>
      <path d="M27 7l-8 12m0-11 7 11" stroke="#965f3c" strokeWidth="3" strokeLinecap="round"/>
      <path d="M5 46H47" stroke="#5b9b61" strokeWidth="4" strokeLinecap="round"/>
    </>
  ),
  mill: (
    <>
      <path d="M14 46 18 22H35L40 46Z" fill="#fff9da" stroke="#bf8952" strokeWidth="2"/>
      <path d="M9 24 26 9 43 24Z" fill="#e27954"/>
      <path d="M26 46V35" stroke="#996247" strokeWidth="7"/>
      <path d="M13 9 39 35M13 35 39 9" stroke="#a57643" strokeWidth="6" strokeLinecap="round"/>
      <circle cx="26" cy="22" r="5" fill="#ffda5b" stroke="#b77342" strokeWidth="2"/>
    </>
  ),
  hill: (
    <>
      <path d="M3 43 20 11Q23 7 26 11L46 43Z" fill="#54869c"/>
      <path d="M13 24L20 11Q23 7 26 11L34 24 24 21 21 26 18 22Z" fill="#fffdfa"/>
      <path d="M17 45 36 25 51 45Z" fill="#85b76b"/>
      <path d="M7 45h38" strokeWidth="3" stroke="#528b78" strokeLinecap="round"/>
    </>
  ),
  grove: (
    <>
      <Pine transform="translate(34 45) scale(1.04)" />
      <Pine transform="translate(15 46) scale(.79)" />
      <circle cx="13" cy="11" r="6" fill="#ffb658"/>
    </>
  ),
};

const colors = {
  cottage: '#fce5ca', boat: '#c9efed', grove: '#e0efc5',
  tent: '#fbe6b0', hill: '#dce7f2', mill: '#f7e1dc',
};

export const IslandSticker = memo(function IslandSticker({ sticker: key }: { sticker: Sticker }) {
  return (
    <svg aria-hidden="true" className="island-sticker" viewBox="0 0 52 52" data-sticker={key}
      width="44" height="44" style={{ backgroundColor: colors[key] }}>
      {icons[key]}
    </svg>
  );
});
