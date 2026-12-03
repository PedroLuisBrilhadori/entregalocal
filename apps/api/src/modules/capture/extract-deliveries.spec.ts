import { extractDeliveries } from './extract-deliveries';

describe('extractDeliveries (batch OCR)', () => {
  it('pairs name + address from a real numbered batch output (tesseract output)', () => {
    const text = [
      'ENTREGAS DE HOJE — LOTE 3',
      '1. Maria Souza',
      'Rua Tiradentes, 145 - Centro',
      '2. Joao Pereira',
      'Rua Cerqueira Cesar, 5O',
      '3. Padaria Bom Dia',
      'Av. dos Trabalhadores, 455',
    ].join('\n');
    const r = extractDeliveries(text);
    expect(r).toHaveLength(3);
    expect(r[0]).toMatchObject({
      name: 'Maria Souza',
      address: 'Rua Tiradentes, 145 - Centro',
    });
    // OCR "5O" → "50"
    expect(r[1].address).toBe('Rua Cerqueira Cesar, 50');
    expect(r[2]).toMatchObject({
      name: 'Padaria Bom Dia',
      address: 'Av. dos Trabalhadores, 455',
    });
  });

  it('address without prior name gets name=null (does not steal header)', () => {
    const r = extractDeliveries('LISTA DE ENTREGAS\nRua Bela Vista, 12');
    expect(r).toHaveLength(1);
    expect(r[0].name).toBeNull();
    expect(r[0].address).toBe('Rua Bela Vista, 12');
  });

  it('varied item prefixes (1) 2 - 3: are removed', () => {
    const r = extractDeliveries(
      [
        '1) Ana',
        'R. das Palmeiras, 88',
        '2 - Bento',
        'Travessa Santo Antonio, 300',
      ].join('\n'),
    );
    expect(r[0].name).toBe('Ana');
    expect(r[1].name).toBe('Bento');
    expect(r[1].address).toContain('Travessa Santo Antonio');
  });

  it('consumed name line does not leak to next address', () => {
    const r = extractDeliveries('Carlos\nRua X, 1\nRua Y, 2');
    expect(r).toHaveLength(2);
    expect(r[0].name).toBe('Carlos');
    expect(r[1].name).toBeNull();
  });

  it('loose lines without street do not generate delivery', () => {
    const r = extractDeliveries('good morning\nthank you\ncome again');
    expect(r).toHaveLength(0);
  });

  it('I and | become 1 in number (Rua Z, I2 → 12)', () => {
    const r = extractDeliveries('Rua Z, I2');
    expect(r[0].address).toBe('Rua Z, 12');
  });
});
