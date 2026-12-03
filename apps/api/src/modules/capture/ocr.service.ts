import { ServiceUnavailableException } from '@nestjs/common';
import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const exec = promisify(execFile);

/**
 * Local OCR via tesseract (tessdata_fast pt-BR/eng in repo: infra/ocr/tessdata).
 * No external service, no cost per photo — fits the driver's
 * daily plan. Requires OCR_TESSDATA in env pointing to the directory.
 */
export class OcrService {
  private get tessdata(): string | null {
    return process.env.OCR_TESSDATA || null;
  }

  get isConfigured(): boolean {
    return Boolean(this.tessdata);
  }

  /** runs OCR on an image (base64 png/jpg) and returns the text */
  async textFrom(imageBase64: string): Promise<string> {
    if (!this.isConfigured) {
      throw new ServiceUnavailableException(
        'OCR not configured (OCR_TESSDATA) — see docs/architecture-concept.md § capture',
      );
    }
    const buf = Buffer.from(imageBase64, 'base64');
    if (buf.length > 8 * 1024 * 1024) {
      throw new ServiceUnavailableException('image exceeds 8 MB');
    }
    // minimum signatures: PNG / JPEG
    const isPng = buf.subarray(0, 4).toString('hex') === '89504e47';
    const isJpg = buf[0] === 0xff && buf[1] === 0xd8;
    if (!isPng && !isJpg) {
      throw new ServiceUnavailableException('unsupported format (PNG/JPG)');
    }
    const dir = await mkdtemp(join(tmpdir(), 'el-ocr-'));
    try {
      const img = join(dir, 'photo'); // tesseract detects from content
      await writeFile(img, buf);
      const { stdout } = await exec(
        'tesseract',
        [img, 'stdout', '-l', 'por+eng', '--psm', '4'],
        {
          env: { ...process.env, TESSDATA_PREFIX: this.tessdata! },
          timeout: 20000,
        },
      );
      return stdout;
    } finally {
      // LGPD: photo is never persisted — temp dir always removed
      await rm(dir, { recursive: true, force: true }).catch(() => undefined);
    }
  }
}
