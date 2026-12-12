import QRCode from 'qrcode';

/** A QR code drawn as one SVG path on the server, so it is sharp at any size and needs no script or image file. */
export function AppQr({ value, label, size = 132 }: { value: string; label: string; size?: number }) {
  const { modules } = QRCode.create(value, { errorCorrectionLevel: 'M' });
  const count = modules.size;
  let path = '';
  for (let row = 0; row < count; row++) {
    for (let col = 0; col < count; col++) {
      if (modules.get(row, col)) path += `M${col} ${row}h1v1h-1z`;
    }
  }
  return <svg role="img" aria-label={label} width={size} height={size} viewBox={`-2 -2 ${count + 4} ${count + 4}`} shapeRendering="crispEdges">
    <rect x="-2" y="-2" width={count + 4} height={count + 4} fill="#FFFFFF" />
    <path d={path} fill="#0B0D12" />
  </svg>;
}
