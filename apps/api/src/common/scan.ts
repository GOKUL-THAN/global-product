import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { connect } from 'net';

/**
 * Sends a file to a ClamAV daemon (INSTREAM) when CLAMAV_HOST is set. If a scanner is configured but cannot be
 * reached the upload is refused, so files are never accepted unscanned by accident.
 */
export async function scan(content: Buffer): Promise<void> {
  const host = process.env.CLAMAV_HOST;
  if (!host) return;
  const reply = await new Promise<string>((resolve, reject) => {
    const socket = connect(Number(process.env.CLAMAV_PORT ?? 3310), host);
    let out = '';
    socket.setTimeout(20_000, () => socket.destroy(new Error('timed out')));
    socket.on('error', reject);
    socket.on('data', (d) => (out += d.toString()));
    socket.on('close', () => resolve(out));
    socket.on('connect', () => {
      const size = Buffer.alloc(4);
      size.writeUInt32BE(content.length);
      socket.write('zINSTREAM\0');
      socket.write(size);
      socket.write(content);
      socket.write(Buffer.alloc(4));
    });
  }).catch(() => '');
  if (/FOUND/.test(reply)) throw new BadRequestException('This file failed the virus scan');
  if (!/\bOK\b/.test(reply)) throw new ServiceUnavailableException('The virus scanner is unavailable. Try again later.');
}
