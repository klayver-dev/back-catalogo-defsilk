import { describe, expect, it } from 'vitest';
import { calcItemTotal, calcQuoteTotals, MAX_CENTS } from '../utils/quote-calc.ts';
import { addDaysIso, isExpired, todayIso } from '../utils/quote-dates.ts';

describe('cálculos do orçamento (centavos)', () => {
  it('calcula o total da linha com desconto', () => {
    expect(calcItemTotal({ quantity: 3, unitPriceCents: 1999, discountCents: 500 })).toEqual({ grossCents: 5997, totalCents: 5497 });
  });

  it('soma itens, descontos individuais e desconto geral fixo', () => {
    const totals = calcQuoteTotals(
      [
        { quantity: 2, unitPriceCents: 10_000, discountCents: 1_000 },
        { quantity: 1, unitPriceCents: 5_050, discountCents: 0 },
      ],
      'FIXED',
      2_050,
    );
    expect(totals).toEqual({ subtotalCents: 25_050, itemsDiscountCents: 1_000, discountCents: 2_050, totalCents: 22_000 });
  });

  it('desconto percentual em pontos-base sem erro de ponto flutuante (meio para cima)', () => {
    // 10% de R$ 0,05 = 0,5 centavo → arredonda para 1
    expect(calcQuoteTotals([{ quantity: 1, unitPriceCents: 5, discountCents: 0 }], 'PERCENT', 1000).discountCents).toBe(1);
    // 12,5% de R$ 333,33 = 41,66625 → 4167 centavos
    const totals = calcQuoteTotals([{ quantity: 1, unitPriceCents: 33_333, discountCents: 0 }], 'PERCENT', 1250);
    expect(totals).toMatchObject({ discountCents: 4167, totalCents: 29_166 });
    // 0,1 + 0,2 clássico: 3 itens de 10 centavos com 100% → 0
    expect(calcQuoteTotals([{ quantity: 3, unitPriceCents: 10, discountCents: 0 }], 'PERCENT', 10_000).totalCents).toBe(0);
  });

  it('recusa valores negativos, quantidades inválidas e descontos maiores que o valor', () => {
    expect(() => calcItemTotal({ quantity: 0, unitPriceCents: 100, discountCents: 0 })).toThrow('Quantidade inválida');
    expect(() => calcItemTotal({ quantity: 1.5, unitPriceCents: 100, discountCents: 0 })).toThrow('Quantidade inválida');
    expect(() => calcItemTotal({ quantity: 1, unitPriceCents: -1, discountCents: 0 })).toThrow('Preço unitário inválido');
    expect(() => calcItemTotal({ quantity: 1, unitPriceCents: 10.5, discountCents: 0 })).toThrow('Preço unitário inválido');
    expect(() => calcItemTotal({ quantity: 2, unitPriceCents: 100, discountCents: 201 })).toThrow('desconto do item');
    expect(() => calcQuoteTotals([{ quantity: 1, unitPriceCents: 100, discountCents: 0 }], 'FIXED', 101)).toThrow('desconto geral');
    expect(() => calcQuoteTotals([{ quantity: 1, unitPriceCents: 100, discountCents: 0 }], 'PERCENT', 10_001)).toThrow('100%');
    expect(() => calcItemTotal({ quantity: 1_000, unitPriceCents: MAX_CENTS, discountCents: 0 })).toThrow('limite');
  });
});

describe('datas do orçamento', () => {
  it('usa o dia no fuso do Brasil e expira no dia seguinte à validade', () => {
    // 02:00 UTC de 04/12 ainda é 03/12 em São Paulo
    expect(todayIso(new Date('2026-12-04T02:00:00Z'))).toBe('2026-12-03');
    expect(addDaysIso('2026-12-25', 10)).toBe('2027-01-04');
    expect(isExpired('2026-12-03', '2026-12-03')).toBe(false);
    expect(isExpired('2026-12-03', '2026-12-04')).toBe(true);
  });
});
