import type { Wifi } from '../../shared/types';
import { Qr } from './Qr';

/** Phone cameras join the network straight from this. Special characters need a backslash. */
const wifiCode = (w: Wifi) => {
  const esc = (s: string) => s.replace(/([\;,:"])/g, '\\$1');
  return w.password ? `WIFI:T:WPA;S:${esc(w.name)};P:${esc(w.password)};;` : `WIFI:T:nopass;S:${esc(w.name)};;`;
};

export function WifiCard({ wifi, size }: { wifi: Wifi; size: number }) {
  return (
    <div className="wifi">
      <Qr url={wifiCode(wifi)} size={size} label="QR code to join the Wi-Fi" plain />
      <dl>
        <dt>Wi-Fi</dt><dd>{wifi.name}</dd>
        {wifi.password && <><dt>Password</dt><dd>{wifi.password}</dd></>}
      </dl>
    </div>
  );
}
