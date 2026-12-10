import React, { useEffect, useRef } from 'react';
import JsBarcode from 'jsbarcode';

export default function BarcodeCanvas({
  value = '00000000',
  type = 'CODE128',
  width = 200,
  height = 50,
  showText = true
}) {
  const svgRef = useRef(null);

  useEffect(() => {
    const val = String(value || '00000000').trim() || '00000000';
    const upper = String(type || 'CODE128').toUpperCase();

    if (svgRef.current) {
      let format = 'CODE128';
      if (upper === 'EAN13' && /^\d{12,13}$/.test(val)) format = 'EAN13';
      else if (upper === 'EAN8' && /^\d{7,8}$/.test(val)) format = 'EAN8';

      try {
        JsBarcode(svgRef.current, val, {
          format,
          displayValue: showText,
          height: Math.max(24, height - (showText ? 16 : 4)),
          width: 2.2,
          margin: 2,
          font: 'Helvetica, Arial, sans-serif',
          fontSize: 12,
          fontOptions: '',
          textMargin: 2,
          background: 'transparent'
        });
      } catch {
        try {
          JsBarcode(svgRef.current, val, {
            format: 'CODE128',
            displayValue: showText,
            height: Math.max(24, height - 16),
            width: 2.0,
            margin: 2,
            font: 'Helvetica, Arial, sans-serif',
            fontSize: 12,
            fontOptions: '',
            textMargin: 2,
            background: 'transparent'
          });
        } catch {
          // ignore
        }
      }
    }
  }, [value, type, width, height, showText]);

  return <svg ref={svgRef} preserveAspectRatio="xMidYMid meet" style={{ width: '100%', height: '100%', display: 'block' }} />;
}
