import { describe, expect, it } from 'vitest';
import { emailProblem, isAllowedEmail, normalizeEmail, parseCoordinates, profileSlug, sortProfiles } from './helpers';

describe('e-mail validation', () => {
  it('accepts any well-formed address, case-insensitively', () => {
    expect(isAllowedEmail('voorbeeld@example.com')).toBe(true);
    expect(isAllowedEmail('  Voor.Beeld@EXAMPLE.org ')).toBe(true);
    expect(isAllowedEmail('a+camper@gmail.com')).toBe(true);
    expect(isAllowedEmail('iemand@sub.example.co.uk')).toBe(true);
  });
  it('rejects malformed addresses', () => {
    expect(isAllowedEmail('iemand@examplecom')).toBe(false);
    expect(isAllowedEmail('@example.com')).toBe(false);
    expect(isAllowedEmail('twee woorden@example.com')).toBe(false);
    expect(isAllowedEmail('.punt@example.com')).toBe(false);
    expect(isAllowedEmail('dubbel..punt@example.com')).toBe(false);
    expect(isAllowedEmail('a@b@example.com')).toBe(false);
    expect(isAllowedEmail('a/b@example.com')).toBe(false);
    expect(isAllowedEmail('a@-example.com')).toBe(false);
  });
  it('explains the problem in Dutch', () => {
    expect(emailProblem('')).toMatch(/Vul/);
    expect(emailProblem('geenmail')).toMatch(/geen e-mailadres/);
    expect(emailProblem('a b@example.com')).toMatch(/klopt niet/);
    expect(emailProblem('ok@example.com')).toBeNull();
    expect(emailProblem('ok@gmail.com')).toBeNull();
  });
  it('normalizes', () => { expect(normalizeEmail(' A@B.EU ')).toBe('a@b.eu'); });
});

describe('parseCoordinates', () => {
  it('reads the place pin (!3d…!4d…) in preference to the map centre', () => {
    const url = 'https://www.google.com/maps/place/Ergens/@52.0000000,5.0000000,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d52.0907374!4d5.1214201!16s';
    expect(parseCoordinates(url)).toEqual({ lat: 52.0907374, lng: 5.1214201 });
  });
  it('reads the map centre from @lat,lng,zoom', () => {
    expect(parseCoordinates('https://www.google.com/maps/@47.1234,10.9876,14z')).toEqual({ lat: 47.1234, lng: 10.9876 });
  });
  it('reads q=, query= and ll= parameters (also URL-encoded)', () => {
    expect(parseCoordinates('https://maps.google.com/?q=51.5,-0.12')).toEqual({ lat: 51.5, lng: -0.12 });
    expect(parseCoordinates('https://www.google.com/maps/search/?api=1&query=46.97%2C11.0')).toEqual({ lat: 46.97, lng: 11 });
    expect(parseCoordinates('https://maps.google.com/maps?ll=-33.86,151.2&z=10')).toEqual({ lat: -33.86, lng: 151.2 });
  });
  it('reads plain coordinates', () => {
    expect(parseCoordinates('52.37, 4.89')).toEqual({ lat: 52.37, lng: 4.89 });
    expect(parseCoordinates('52.37 4.89')).toEqual({ lat: 52.37, lng: 4.89 });
    expect(parseCoordinates('-12.5;130.8')).toEqual({ lat: -12.5, lng: 130.8 });
  });
  it('reads degrees-minutes-seconds, also with Dutch O/Z', () => {
    expect(parseCoordinates(`52°22'12.0"N 4°53'42.0"E`)).toEqual({ lat: 52.37, lng: 4.895 });
    expect(parseCoordinates(`33°52'0"Z 151°12'0"O`)).toEqual({ lat: -33.866667, lng: 151.2 });
  });
  it('returns null for short links, text and impossible values', () => {
    expect(parseCoordinates('https://maps.app.goo.gl/AbCdEf123')).toBeNull();
    expect(parseCoordinates('Kerkstraat 1, Ergens')).toBeNull();
    expect(parseCoordinates('')).toBeNull();
    expect(parseCoordinates('95, 10')).toBeNull();
    expect(parseCoordinates('10, 190')).toBeNull();
    expect(parseCoordinates('0,0')).toBeNull();
  });
});

describe('profiles', () => {
  it('makes unique slugs', () => {
    expect(profileSlug('Fietsers', [])).toBe('fietsers');
    expect(profileSlug('Café Één!', [])).toBe('cafe-een');
    expect(profileSlug('Ouders', ['ouders', 'ouders-2'])).toBe('ouders-3');
    expect(profileSlug('!!!', [])).toBe('profiel');
  });
  it('sorts iedereen first', () => {
    const ps = [{ id: 'z', name: 'Zus', color: '' }, { id: 'iedereen', name: 'Iedereen', color: '' }, { id: 'a', name: 'Auto', color: '' }];
    expect(sortProfiles(ps).map(p => p.id)).toEqual(['iedereen', 'a', 'z']);
  });
});
