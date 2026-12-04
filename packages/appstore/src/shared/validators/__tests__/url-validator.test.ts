import { isValidLogoUrl, isValidUrl } from '../url-validator';

// Must stay in line with what Station accepts, see `packages/app/manifests/validate-private.ts`
describe('isValidUrl', () => {
  it.each([
    'https://chat.example.com/',
    'http://10.0.0.2:8065/login',
  ])('accepts %s', (url) => {
    expect(isValidUrl(url)).toBe(true);
  });

  it.each([
    'chat.example.com',
    'file:///C:/Windows/System32/cmd.exe',
    'station://appstore',
    'javascript:alert(1)',
    '',
  ])('refuses %s', (url) => {
    expect(isValidUrl(url)).toBe(false);
  });
});

describe('isValidLogoUrl', () => {
  it.each([
    'https://chat.example.com/logo.png',
    'data:image/png;base64,AAAA',
  ])('accepts %s', (url) => {
    expect(isValidLogoUrl(url)).toBe(true);
  });

  it.each([
    'file:///C:/secret.png',
    'data:text/html,<b>x</b>',
    'logo.png',
    '',
  ])('refuses %s', (url) => {
    expect(isValidLogoUrl(url)).toBe(false);
  });
});
