import { isIP } from 'net';

/** True only for addresses on the public internet. Used before the server makes a request to a URL a user typed. */
export function isPublicIp(ip: string): boolean {
  const kind = isIP(ip);
  if (kind === 4) {
    const [a, b, c] = ip.split('.').map(Number);
    if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
    if (a === 100 && b >= 64 && b <= 127) return false; // carrier-grade NAT
    if (a === 169 && b === 254) return false; // link-local, cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && (b === 168 || (b === 0 && (c === 0 || c === 2)))) return false;
    if (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) return false;
    if (a === 203 && b === 0 && c === 113) return false;
    return true;
  }
  if (kind === 6) {
    // Only global unicast (2000::/3). That excludes loopback, unique-local, link-local and IPv4-mapped forms.
    const head = ip.toLowerCase().split(':')[0];
    const first = parseInt(head || '0', 16);
    if (first < 0x2000 || first > 0x3fff) return false;
    const second = parseInt(ip.split(':')[1] || '0', 16);
    if (first === 0x2002) return false; // 6to4 embeds an IPv4 address
    if (first === 0x2001 && (second === 0 || second === 0xdb8)) return false; // Teredo, documentation
    return true;
  }
  return false;
}
