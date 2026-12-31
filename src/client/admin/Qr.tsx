import QRCodeStyling from 'qr-code-styling';
import { useEffect, useRef } from 'react';

const LOGO = 'data:image/svg+xml;utf8,' + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200">
    <circle cx="100" cy="100" r="98" fill="#0f3d2e"/>
    <path d="M136 84h14a16 16 0 0 1 16 16v22a16 16 0 0 1-16 16h-14" fill="none" stroke="#fff5dc" stroke-width="12"/>
    <rect x="54" y="66" width="84" height="94" rx="12" fill="#f5b52e"/>
    <path d="M50 74a19 19 0 0 1 22-26 26 26 0 0 1 46-2 20 20 0 0 1 24 28c-3 8-13 9-18 5-5 9-18 9-24 1-6 8-19 8-24 0-8 7-22 4-26-6z" fill="#fff5dc"/>
    <path d="M80 98v44M112 98v44" stroke="#1c1a14" stroke-width="9" stroke-linecap="round"/>
  </svg>`);

/** Funky but scannable: dark dots on cream, high error correction, small logo. */
/** plain leaves out the logo, which small codes full of data can't spare room for. */
export function Qr({ url, size, label, plain }: { url: string; size: number; label?: string; plain?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const qr = new QRCodeStyling({
      width: size, height: size, type: 'canvas', data: url, margin: Math.round(size * 0.06), image: plain ? undefined : LOGO,
      qrOptions: { errorCorrectionLevel: 'H' },
      imageOptions: { imageSize: 0.32, margin: Math.round(size * 0.008), hideBackgroundDots: true },
      backgroundOptions: { color: '#fff5dc' },
      dotsOptions: { type: 'extra-rounded', gradient: { type: 'linear', rotation: Math.PI / 4, colorStops: [
        { offset: 0, color: '#c22a1c' }, { offset: 0.5, color: '#7a1f5c' }, { offset: 1, color: '#0f5a3f' }] } },
      cornersSquareOptions: { type: 'extra-rounded', color: '#0f3d2e' },
      cornersDotOptions: { type: 'dot', color: '#c22a1c' },
    });
    const el = box.current!;
    el.replaceChildren();
    qr.append(el);
  }, [url, size, plain]);
  return <div className="qr" ref={box} role="img" aria-label={label ?? `QR code for ${url}`} style={{ width: size, height: size }} />;
}
