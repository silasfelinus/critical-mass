// Read-only visual themes: no prices, targets, tiers or trading configuration.
const palettes = {
  BTC: { name: 'Golden Grove', colors: [0xffc65c, 0xffe5a1, 0xff9750, 0xc4d67b, 0xfbca85], soil: 0x574033, floor: 0x263c33, rim: 0xa7834e, canopy: 0xffd695, stem: 0x8c623d, accent: 0x76dbb2, petals: 8, crystal: true },
  DOGE: { name: 'Coral Bloom Garden', colors: [0xff9eae, 0xffbd82, 0xffd8ab, 0x80e5c5, 0xef9edb], soil: 0x533451, floor: 0x243a45, rim: 0xb46c81, canopy: 0xffc3ca, stem: 0x388f86, accent: 0x98f0dd, petals: 11, crystal: false },
  ETH: { name: 'Ether Conservatory', colors: [0xc5a9ff, 0x9fcedf, 0xebc7ff, 0x94b7ff, 0xffb8ec], soil: 0x373354, floor: 0x242645, rim: 0x8e81bc, canopy: 0xa7b7ff, stem: 0x559697, accent: 0xaca4ff, petals: 6, crystal: true },
  SOL: { name: 'Prismatic Wilds', colors: [0x72f5bf, 0xb6a0ff, 0xff97d9, 0x67dbff, 0xffd588], soil: 0x3b3850, floor: 0x213b40, rim: 0x8179bf, canopy: 0x9bd5d8, stem: 0x368e77, accent: 0xc5a9ff, petals: 9, crystal: true },
  default: { name: 'Alien Conservatory', colors: [0x62ffb7, 0x9edbff, 0xdf91ff, 0xffc16c, 0xf69bc8], soil: 0x31254a, floor: 0x1d153e, rim: 0x6b527f, canopy: 0xe4dbff, stem: 0x2d9f76, accent: 0x96edca, petals: 7, crystal: false },
}

export function gardenTheme(asset) {
  const key = typeof asset === 'string' ? asset.trim().toUpperCase() : ''
  return Object.hasOwn(palettes, key) ? palettes[key] : palettes.default
}

export const gardenZoom = value => Math.max(.75, Math.min(2.5, value))
