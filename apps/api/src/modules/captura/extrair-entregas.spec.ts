import { extrairEntregas } from './extrair-entregas';

describe('extrairEntregas (batch OCR)', () => {
  it('pairs name + address from a real numbered batch output (tesseract output)', () => {
    const texto = [
      'ENTREGAS DE HOJE — LOTE 3',
      '1. Maria Souza',
      'Rua Tiradentes, 145 - Centro',
      '2. Joao Pereira',
      'Rua Cerqueira Cesar, 5O',
      '3. Padaria Bom Dia',
      'Av. dos Trabalhadores, 455',
    ].join('\n');
    const r = extrairEntregas(texto);
    expect(r).toHaveLength(3);
    expect(r[0]).toMatchObject({ nome: 'Maria Souza', endereco: 'Rua Tiradentes, 145 - Centro' });
    // OCR "5O" → "50"
    expect(r[1].endereco).toBe('Rua Cerqueira Cesar, 50');
    expect(r[2]).toMatchObject({ nome: 'Padaria Bom Dia', endereco: 'Av. dos Trabalhadores, 455' });
  });

  it('address without prior name gets name=null (does not steal header)', () => {
    const r = extrairEntregas('LISTA DE ENTREGAS\nRua Bela Vista, 12');
    expect(r).toHaveLength(1);
    expect(r[0].nome).toBeNull();
    expect(r[0].endereco).toBe('Rua Bela Vista, 12');
  });

  it('varied item prefixes (1) 2 - 3: are removed', () => {
    const r = extrairEntregas([
      '1) Ana',
      'R. das Palmeiras, 88',
      '2 - Bento',
      'Travessa Santo Antonio, 300',
    ].join('\n'));
    expect(r[0].nome).toBe('Ana');
    expect(r[1].nome).toBe('Bento');
    expect(r[1].endereco).toContain('Travessa Santo Antonio');
  });

  it('consumed name line does not leak to next address', () => {
    const r = extrairEntregas('Carlos\nRua X, 1\nRua Y, 2');
    expect(r).toHaveLength(2);
    expect(r[0].nome).toBe('Carlos');
    expect(r[1].nome).toBeNull();
  });

  it('loose lines without street do not generate delivery', () => {
    const r = extrairEntregas('bom dia\nobrigado\nvolte sempre');
    expect(r).toHaveLength(0);
  });

  it('I and | become 1 in number (Rua Z, I2 → 12)', () => {
    const r = extrairEntregas('Rua Z, I2');
    expect(r[0].endereco).toBe('Rua Z, 12');
  });
});
