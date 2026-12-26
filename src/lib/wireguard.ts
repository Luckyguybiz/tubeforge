import { generateKeyPairSync } from 'crypto';
import { execSync } from 'child_process';
import { db } from '@/server/db';

export function generateWireGuardKeys(): { privateKey: string; publicKey: string } {
  const { publicKey, privateKey } = generateKeyPairSync('x25519', {
    publicKeyEncoding: { type: 'spki', format: 'der' },
    privateKeyEncoding: { type: 'pkcs8', format: 'der' },
  });
  const rawPrivate = privateKey.subarray(privateKey.length - 32);
  const rawPublic = publicKey.subarray(publicKey.length - 32);
  return {
    privateKey: rawPrivate.toString('base64'),
    publicKey: rawPublic.toString('base64'),
  };
}

export async function allocateIp(): Promise<string> {
  // Scan all assigned IPs numerically rather than sorting strings lexicographically
  // ("10.8.0.9" > "10.8.0.10" as text would collide permanently after the 9th peer)
  // and reuse gaps left by deleted peers.
  const peers = await db.vpnPeer.findMany({
    select: { assignedIp: true },
  });
  const usedOctets = new Set<number>();
  for (const peer of peers) {
    const match = /^10\.8\.0\.(\d{1,3})$/.exec(peer.assignedIp);
    if (match) {
      usedOctets.add(Number(match[1]));
    }
  }
  for (let octet = 2; octet <= 254; octet++) {
    if (!usedOctets.has(octet)) {
      return `10.8.0.${octet}`;
    }
  }
  throw new Error('VPN IP pool exhausted');
}

export function generateConfig(privateKey: string, assignedIp: string): string {
  const serverPubKey = process.env.VPN_SERVER_PUBLIC_KEY || '';
  const endpoint = process.env.VPN_SERVER_ENDPOINT || '57.128.254.111:51820';
  return `[Interface]
PrivateKey = ${privateKey}
Address = ${assignedIp}/32
DNS = 1.1.1.1, 8.8.8.8

[Peer]
PublicKey = ${serverPubKey}
Endpoint = ${endpoint}
AllowedIPs = 0.0.0.0/0
PersistentKeepalive = 25
`;
}

export function addPeerToServer(publicKey: string, assignedIp: string): void {
  // Validate inputs to prevent command injection
  if (!/^[A-Za-z0-9+/=]{43,44}$/.test(publicKey)) throw new Error('Invalid public key format');
  if (!/^10\.8\.0\.\d{1,3}$/.test(assignedIp)) throw new Error('Invalid IP format');
  execSync(`sudo wg set wg0 peer "${publicKey}" allowed-ips "${assignedIp}/32"`, { timeout: 5000 });
  execSync('sudo wg-quick save wg0', { timeout: 5000 });
}

export function removePeerFromServer(publicKey: string): void {
  if (!/^[A-Za-z0-9+/=]{43,44}$/.test(publicKey)) throw new Error('Invalid public key format');
  execSync(`sudo wg set wg0 peer "${publicKey}" remove`, { timeout: 5000 });
  execSync('sudo wg-quick save wg0', { timeout: 5000 });
}
