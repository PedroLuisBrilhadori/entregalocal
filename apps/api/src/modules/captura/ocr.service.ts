import { ServiceUnavailableException } from '@nestjs/common';
import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const exec = promisify(execFile);

/**
 * OCR local via tesseract (tessdata_fast pt-BR no repo: infra/ocr/tessdata).
 * Sem serviço externo, sem custo por foto — combina com o plano diário do
 * motorista. Requer OCR_TESSDATA no env apontando pro diretório.
 */
export class OcrService {
  private get tessdata(): string | null {
    return process.env.OCR_TESSDATA || null;
  }

  get configurado(): boolean {
    return Boolean(this.tessdata);
  }

  /** roda o OCR numa imagem (png/jpg base64) e devolve o texto */
  async textoDe(imagemBase64: string): Promise<string> {
    if (!this.configurado) {
      throw new ServiceUnavailableException(
        'OCR não configurado (OCR_TESSDATA) — ver docs/concepcao.md § captura',
      );
    }
    const buf = Buffer.from(imagemBase64, 'base64');
    if (buf.length > 8 * 1024 * 1024) {
      throw new ServiceUnavailableException('imagem acima de 8 MB');
    }
    // assinaturas mínimas: PNG / JPEG
    const ehPng = buf.subarray(0, 4).toString('hex') === '89504e47';
    const ehJpg = buf[0] === 0xff && buf[1] === 0xd8;
    if (!ehPng && !ehJpg) {
      throw new ServiceUnavailableException('formato não suportado (PNG/JPG)');
    }
    const dir = await mkdtemp(join(tmpdir(), 'el-ocr-'));
    try {
      const img = join(dir, 'foto'); // tesseract detecta pelo conteúdo
      await writeFile(img, buf);
      const { stdout } = await exec(
        'tesseract',
        [img, 'stdout', '-l', 'por+eng', '--psm', '4'],
        { env: { ...process.env, TESSDATA_PREFIX: this.tessdata! }, timeout: 20000 },
      );
      return stdout;
    } finally {
      // LGPD: a foto nunca persiste — dir temporário sempre removido
      await rm(dir, { recursive: true, force: true }).catch(() => undefined);
    }
  }
}
