import { describe, expect, it } from 'vitest';
import { parseEmailCampaignRecipients } from './recipients';

describe('parseEmailCampaignRecipients', () => {
  it('reads one address per line, normalizes whitespace and removes duplicates', () => {
    expect(
      parseEmailCampaignRecipients(
        ' ana@example.com \r\n\r\nANA@example.com\rion@example.com\n'
      )
    ).toEqual([
      { email: 'ana@example.com', name: null },
      { email: 'ion@example.com', name: null },
    ]);
  });

  it('reports the original line number of an invalid address, including blank lines', () => {
    expect(() => parseEmailCampaignRecipients('ana@example.com\n\nnot-an-address')).toThrow('rândul 3');
  });

  it('rejects multiple addresses on one line and CSV-style input', () => {
    expect(() => parseEmailCampaignRecipients('ana@example.com,ion@example.com')).toThrow('o singură adresă pe rând');
    expect(() => parseEmailCampaignRecipients('email\nana@example.com')).toThrow('rândul 1');
  });

  it('rejects empty or whitespace-only lists', () => {
    expect(() => parseEmailCampaignRecipients(' \n\r\n\t')).toThrow('cel puțin o adresă');
  });

  it('limits a campaign to 1,000 unique recipients', () => {
    const addresses = Array.from({ length: 1000 }, (_, index) => `person${index}@example.com`);
    expect(parseEmailCampaignRecipients(addresses.join('\n'))).toHaveLength(1000);
    expect(() => parseEmailCampaignRecipients([...addresses, 'extra@example.com'].join('\n'))).toThrow('maximum 1000');
  });
});
