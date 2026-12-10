import React from 'react';

const COLOUR_HEX = {
  BLK: '#141517',
  BLACK: '#141517',
  WHT: '#FFFFFF',
  WHITE: '#FFFFFF',
  'OFF WHT': '#F5F2EB',
  CRM: '#F3EAD8',
  CREAM: '#F3EAD8',
  CREM: '#F3EAD8',
  BEG: '#D9C8AE',
  BEIGE: '#D9C8AE',
  'SD BEG': '#CBB99B',
  STONE: '#B9B3A9',
  GRY: '#7C8088',
  GREY: '#7C8088',
  'LT GRY': '#B8BCC2',
  'LT GREY': '#B8BCC2',
  LTGRY: '#B8BCC2',
  SILV: '#C0C5CE',
  BRWN: '#6F4E37',
  BROWN: '#6F4E37',
  'DK BRWN': '#3E2723',
  DRKBRWN: '#3E2723',
  'NW BRWN': '#7A5438',
  TAN: '#C19A6B',
  GOLD: '#C89D3C',
  GRN: '#2D5A3F',
  GREEN: '#2D5A3F',
  'LTGRN': '#7BA687',
  PISTA: '#A5C489',
  PARTGRN: '#4E7A55',
  OLIVE: '#556B2F',
  TEAL: '#0F766E',
  NAVY: '#1E3A5F',
  DNVY: '#162944',
  BLU: '#2563EB',
  BLUE: '#2563EB',
  SKYBLU: '#60A5FA',
  BLUSHD: '#3B5998',
  BRNZ: '#8C6239',
  YLW: '#EAB308',
  MOUSE: '#8C847E',
  MUSE: '#8C847E'
};

export function getColourHex(code) {
  const key = String(code || '').trim().toUpperCase();
  return COLOUR_HEX[key] || '#9CA3AF';
}

export default function ColourSwatch({ colour, size = 14, showLabel = true }) {
  const hex = getColourHex(colour);
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
      <span
        style={{
          width: size,
          height: size,
          borderRadius: '50%',
          backgroundColor: hex,
          border: '1px solid rgba(20,21,23,0.22)',
          display: 'inline-block',
          flexShrink: 0
        }}
      />
      {showLabel && <span style={{ fontSize: 12, fontWeight: 500 }}>{colour}</span>}
    </span>
  );
}
