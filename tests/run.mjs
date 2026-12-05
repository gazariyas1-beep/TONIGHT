/**
 * Test runner.
 *
 * The modules under test import React Native, which node cannot load, so this
 * bundles each *.test.ts with the native edges replaced by stubs and runs the
 * result. Only pure logic belongs here — anything that needs a real device or
 * a real database is not testable this way and should not pretend to be.
 *
 *   npm test
 */
import { readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import * as esbuild from 'esbuild';

const here = dirname(fileURLToPath(import.meta.url));

const stubs = {
  // Enough React Native for modules that define styles at import time. These
  // are never rendered here; only the values they compute are inspected.
  'react-native': `
    const C = (name) => { const f = () => null; f.displayName = name; return f; };
    export const Platform = { OS: 'ios', select: (o) => o.ios ?? o.default };
    export const AppState = { addEventListener: () => ({ remove() {} }) };
    export const StyleSheet = {
      create: (o) => o,
      flatten: (o) => Array.isArray(o) ? Object.assign({}, ...o.filter(Boolean)) : o,
      absoluteFill: {},
      hairlineWidth: 1,
    };
    export const processColor = (c) => c;
    export const useWindowDimensions = () => ({ width: 390, height: 844 });
    export const useColorScheme = () => 'dark';
    export const Dimensions = { get: () => ({ width: 390, height: 844 }) };
    export const AccessibilityInfo = {
      isReduceMotionEnabled: async () => false,
      addEventListener: () => ({ remove() {} }),
      announceForAccessibility: () => {},
    };
    export const Animated = { View: C('Animated.View'), Text: C('Animated.Text'), Value: class { constructor(v){this.v=v} }, spring: () => ({ start() {} }), timing: () => ({ start() {} }) };
    export const Easing = { out: (f) => f, ease: (x) => x };
    export const View = C('View');
    export const Text = C('Text');
    export const Image = C('Image');
    export const Pressable = C('Pressable');
    export const ScrollView = C('ScrollView');
    export const TextInput = C('TextInput');
    export const Switch = C('Switch');
    export const ActivityIndicator = C('ActivityIndicator');
    export const StatusBar = C('StatusBar');`,
  'expo-linear-gradient': `export const LinearGradient = () => null;`,
  'react-native-url-polyfill/auto': 'export {};',
  // A working in-memory AsyncStorage that a test can deliberately break, so
  // fail-soft behaviour is testable rather than assumed.
  '@react-native-async-storage/async-storage': `
    const mem = new Map();
    let broken = false;
    const check = () => { if (broken) throw new Error('storage unavailable'); };
    export default {
      getItem: async (k) => { check(); return mem.has(k) ? mem.get(k) : null; },
      setItem: async (k, v) => { check(); mem.set(k, v); },
      removeItem: async (k) => { check(); mem.delete(k); },
      // Test controls, on the default export so a test needs one import.
      __setBroken: (v) => { broken = v; },
      __clear: () => { mem.clear(); broken = false; },
    };`,
  '@supabase/supabase-js': 'export const createClient=()=>null;',
  // Records what was played so a test can assert the mute actually mutes.
  'expo-audio': `
    const played = [];
    let mode = null;
    export const __played = () => played.slice();
    export const __mode = () => mode;
    export const __reset = () => { played.length = 0; mode = null; };
    export const setAudioModeAsync = async (m) => { mode = m; };
    export const createAudioPlayer = (src) => ({
      src,
      play() { played.push(src && src.__cue ? src.__cue : 'cue'); },
      seekTo: async () => {},
      remove() {},
    });`,
};

const escape = (s) => s.replace(/[/@.*+?^${}()|[\]\\]/g, '\\$&');
const stubPlugin = {
  name: 'stub-native',
  setup(b) {
    const filter = new RegExp(`^(${Object.keys(stubs).map(escape).join('|')})$`);
    b.onResolve({ filter }, (a) => ({ path: a.path, namespace: 'stub' }));
    b.onLoad({ filter: /.*/, namespace: 'stub' }, (a) => ({ contents: stubs[a.path], loader: 'js' }));
  },
};

const files = readdirSync(here).filter((f) => f.endsWith('.test.ts')).sort();
if (!files.length) {
  console.log('No tests found.');
  process.exit(0);
}

let failed = 0;
for (const file of files) {
  console.log(`\n${file}`);
  const out = join(here, `.${file}.cjs`);
  await esbuild.build({
    entryPoints: [join(here, file)],
    bundle: true, platform: 'node', format: 'cjs', outfile: out,
    logLevel: 'error', plugins: [stubPlugin],
    // Audio files are required for their asset id only; node has no use for
    // the bytes.
    loader: { '.wav': 'empty' },
  });
  try {
    execFileSync(process.execPath, [out], { stdio: 'inherit' });
  } catch {
    failed += 1;
  }
}
process.exit(failed);
