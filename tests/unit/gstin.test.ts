import { describe, expect, it } from 'vitest';
import { gstinCheckChar, gstinProblem } from '@/lib/gstin';
import { gstSchema } from '@/lib/validations';

describe('GSTIN check digit', () => {
  it('accepts well-formed GSTINs with a correct check character', () => {
    // Publicly listed GSTINs used as examples in GST documentation and invoices.
    for (const g of ['27AAPFU0939F1ZV', '29AAGCB7383J1Z4', '33AAACH7409R1Z8']) expect(gstinProblem(g)).toBeNull();
  });

  it('catches a single-character typo', () => {
    expect(gstinProblem('27AAPFU0939F1ZW')).toBe('checksum');
    expect(gstinProblem('27AAPFU0938F1ZV')).toBe('checksum');
  });

  it('rejects bad shape and unknown state codes', () => {
    expect(gstinProblem('27AAPFU0939F1Z')).toBe('format');
    expect(gstinProblem('27AAPFU0939F0ZV')).toBe('format'); // entity number can't be 0
    const fake = '45ABCDE1234F1Z';
    expect(gstinProblem(fake + gstinCheckChar(fake))).toBe('state');
  });

  it('the server schema normalises case and applies the checksum', () => {
    expect(gstSchema.parse(' 27aapfu0939f1zv ')).toBe('27AAPFU0939F1ZV');
    expect(gstSchema.safeParse('29ABCDE1234F1Z5').success).toBe(false);
  });
});
