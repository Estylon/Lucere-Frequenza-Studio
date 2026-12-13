import { spawn, spawnSync } from 'node:child_process';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdtemp, rm, rmdir, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const ffmpeg = process.env.FREQUENZA_FFMPEG || 'ffmpeg';
export const canTag = spawnSync(ffmpeg, ['-version'], { stdio: 'ignore', windowsHide: true, timeout: 5000 }).status === 0;

function remux(args, signal) {
  return new Promise((resolve, reject) => {
    const proc = spawn(ffmpeg, args, { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true, signal });
    let text = '';
    proc.stderr.setEncoding('utf8');
    proc.stderr.on('data', chunk => { text = (text + chunk).slice(-2500); });
    proc.once('error', reject);
    proc.once('close', code => {
      if (code === 0) resolve();
      else reject(new Error(text || 'FFmpeg did not complete the export.'));
    });
  });
}

export async function exportTagged({ response, dir, format, title, tags, disposition, res, signal }) {
  const temp = await mkdtemp(join(dir, '.export-'));
  const input = join(temp, 'source.' + format);
  const output = join(temp, 'tagged.' + format);
  const cover = join(temp, tags.cover_type === 'image/png' ? 'cover.png' : 'cover.jpg');
  try {
    await pipeline(Readable.fromWeb(response.body), createWriteStream(input, { flags: 'wx' }), { signal });
    const args = ['-hide_banner', '-nostdin', '-loglevel', 'error', '-i', input];
    if (tags.cover) {
      await writeFile(cover, tags.cover, { flag: 'wx' });
      args.push('-i', cover);
    }
    args.push('-map', '0:a:0', '-c:a', 'copy', '-metadata', 'title=' + title);
    if (tags.artist) args.push('-metadata', 'artist=' + tags.artist);
    if (tags.album) args.push('-metadata', 'album=' + tags.album);
    if (tags.cover) {
      args.push('-map', '1:v:0', '-c:v', 'copy', '-disposition:v:0', 'attached_pic',
        '-metadata:s:v:0', 'title=Album cover', '-metadata:s:v:0', 'comment=Cover (front)');
    }
    if (format === 'mp3') args.push('-id3v2_version', '3');
    await remux([...args, output], signal);
    const { size } = await stat(output);
    res.writeHead(200, {
      'Content-Type': format === 'mp3' ? 'audio/mpeg' : 'audio/flac',
      'Content-Length': size,
      'Content-Disposition': disposition,
      'Cache-Control': 'no-store'
    });
    await pipeline(createReadStream(output), res, { signal });
  } finally {
    await Promise.all([input, output, cover].map(file => rm(file, { force: true })));
    await rmdir(temp);
  }
}
