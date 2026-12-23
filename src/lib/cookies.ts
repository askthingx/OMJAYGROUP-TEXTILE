export const SESSION_COOKIE = 'ojc_session';
/** Theme and text size are written by the browser itself, so switching them never reloads the screen. */
export const THEME_COOKIE = 'ojc_mode';
export const FONT_COOKIE = 'ojc_text';

export type Theme = 'light' | 'dark';
export type FontSize = 'default' | 'big' | 'xl';
export const asTheme = (value: unknown): Theme => (value === 'dark' ? 'dark' : 'light');
export const asFontSize = (value: unknown): FontSize => (value === 'big' || value === 'xl' ? value : 'default');

export const cookieOptions = (maxAge: number) => ({
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: process.env.NODE_ENV === 'production',
  path: '/',
  maxAge,
});
export const LANGUAGE_COOKIE = 'ojc_language';
