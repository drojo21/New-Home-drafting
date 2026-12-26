// Copies the two third-party browser files the app needs into public/vendor.
import { cp, mkdir } from 'node:fs/promises';
const root = new URL('..', import.meta.url);
const vendor = new URL('public/vendor/', root);
await mkdir(vendor, { recursive: true });
await cp(new URL('node_modules/mediabunny/dist/bundles/mediabunny.min.mjs', root), new URL('mediabunny.js', vendor));
await cp(new URL('node_modules/@fontsource-variable/archivo/files/archivo-latin-standard-normal.woff2', root), new URL('archivo.woff2', vendor));
