export type Kind = 'eat' | 'drink' | 'do';

export type Venue = {
  id: string;
  name: string;
  kind: Kind;
  price: 1 | 2 | 3;
  dist: number;
  line: string;
  hue: number;
  ini: string;
  photo?: string;
  photoName?: string;
};

const CDN = 'https://d8j0ntlcm91z4.cloudfront.net/user_3K4ue2DEKeDEOIRMWeThh6lcFWn';

// Sample listings. Photos were generated with Higgsfield; the app falls back to gradient art if one fails to load.
export const VENUES: Venue[] = [
  { id: 'taco', name: 'Taco Lab', kind: 'eat', price: 1, dist: 0.4, line: 'Al pastor and a build-your-own salsa bar', hue: 14, ini: 'TL', photo: `${CDN}/hf_20261204_024157_b0c3d21c-d0f0-4f33-b327-a1c46c1b70ef.jpeg` },
  { id: 'pizza', name: 'Ember Pizza', kind: 'eat', price: 2, dist: 0.8, line: 'Wood-fired pies, big shared tables', hue: 350, ini: 'EP', photo: `${CDN}/hf_20261204_024156_3a71e0b9-2f9a-4a0a-91e6-5a00bef05af3.jpeg` },
  { id: 'ramen', name: 'Noodle Hall', kind: 'eat', price: 1, dist: 1.1, line: 'Six broths, ten minutes to a seat', hue: 32, ini: 'NH', photo: `${CDN}/hf_20261204_024226_71102102-b3a7-45d7-b86e-b63b8f8b358a.jpeg` },
  { id: 'roof', name: 'Rooftop Hour', kind: 'drink', price: 3, dist: 1.6, line: 'Cocktails with a skyline view', hue: 268, ini: 'RH', photo: `${CDN}/hf_20261204_024228_932c0c54-b8fe-422f-81b7-a0ab58e7014f.jpeg` },
  { id: 'pin', name: 'Pin & Pour', kind: 'do', price: 2, dist: 2.0, line: 'Bowling lanes, craft taps, arcade corner', hue: 195, ini: 'PP', photo: `${CDN}/hf_20261204_024238_48ae32f6-8fa9-4923-aaa3-94762e686f6c.jpeg` },
  { id: 'kara', name: 'Karaoke Box', kind: 'do', price: 2, dist: 1.3, line: 'Private rooms by the hour, 40k songs', hue: 312, ini: 'KB', photo: `${CDN}/hf_20261204_024157_88e0279a-bb7d-4d74-b06d-0915474067a9.jpeg` },
  { id: 'market', name: 'Night Market', kind: 'eat', price: 1, dist: 0.9, line: 'Twenty food stalls, live DJ on weekends', hue: 150, ini: 'NM', photo: `${CDN}/hf_20261204_024237_bbd13bcc-c83f-4b27-bbc6-a8ffeec9cd81.jpeg` },
  { id: 'games', name: 'Board Game Cafe', kind: 'do', price: 1, dist: 0.6, line: '800 games, a teacher at every table', hue: 95, ini: 'BG', photo: `${CDN}/hf_20261204_024157_4edcc9a3-66d5-4777-8d97-ebcc16f9fedc.jpeg` },
  { id: 'wine', name: 'Cellar Bar', kind: 'drink', price: 2, dist: 1.0, line: 'Natural wine flights and cheese boards', hue: 335, ini: 'CB', photo: `${CDN}/hf_20261204_024257_e6b687ef-4a42-4c60-8856-6860e449120f.jpeg` },
  { id: 'brew', name: 'Hop Yard', kind: 'drink', price: 1, dist: 0.7, line: 'Backyard beer garden with string lights', hue: 44, ini: 'HY', photo: `${CDN}/hf_20261204_024257_f40dc190-9ca9-4e86-949a-4166bab0e0ef.jpeg` },
];

export const HERO = {
  hue: 340,
  ini: 'TP',
  photo: `${CDN}/hf_20261204_024314_d095de94-cf00-400e-a9c4-7e96311b07f1.jpeg`,
};

export const FRIENDS: { n: string; fav: Kind }[] = [
  { n: 'Maya', fav: 'eat' },
  { n: 'Jordan', fav: 'do' },
  { n: 'Sam', fav: 'drink' },
  { n: 'Priya', fav: 'eat' },
  { n: 'Leo', fav: 'do' },
];

export const PRICE = ['', '$', '$$', '$$$'];
/** Spoken form of the price, since a screen reader reads "$$" as "dollar dollar". */
export const PRICE_WORD = ['', 'inexpensive', 'moderately priced', 'expensive'];
export const KIND_LABEL: Record<Kind, string> = { eat: 'Eat', drink: 'Drinks', do: 'Activity' };

export function hash(s: string): number {
  let h = 2166136261;
  for (const c of s) {
    h ^= c.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % 100;
}

export function hueOf(s: string): number {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360;
  return h;
}

export function friendLikes(friend: string, v: Venue, budget: number): boolean {
  const fr = FRIENDS.find((f) => f.n === friend);
  let p = v.price <= budget ? 58 : 25;
  if (fr && v.kind === fr.fav) p += 22;
  return hash(friend + v.id) < p;
}
