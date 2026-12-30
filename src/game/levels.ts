import type { LightingPreset } from './types';

export interface LevelPalette {
  grass: string;
  forest: string;
  dirt: string;
  mud: string;
  deepMud: string;
  rock: string;
  gravel: string;
  waterColor: string;
  mudWaterColor: string;
  foliage1: string;
  foliage2: string;
  foliage3: string;
  tuft1: string;
  tuft2: string;
  woodTint: string;
}

export interface LevelWaterDef {
  s: number;
  offsetLat?: number;
  radiusX: number;
  radiusZ: number;
  isMudPit: boolean;
  carveDepth: number;
  surfaceLift?: number;
}

export interface LevelDef {
  id: number;
  code: string;
  name: string;
  region: string;
  difficulty: 'Easy' | 'Medium' | 'Hard' | 'Extreme';
  description: string;
  seed: number;
  lighting: LightingPreset;
  fogDensity: number;
  parTimeSec: number;
  treeDensity: number; // 0.3..1.2
  rockCount: number; // 40..130
  hillScale: number; // 0.6..1.7
  mudMultiplier: number; // 0.5..1.5
  controlPts: Array<[number, number, number]>;
  mudZones: Array<[number, number, number]>; // [startS, endS, intensity]
  rockZone: [number, number];
  bridgeS: number[];
  waterZones: LevelWaterDef[];
  checkpointNames: string[];
  palette: LevelPalette;
  isFreeRoam?: boolean;
  worldSize?: number;
}

export const FREE_ROAM_LEVEL_ID = 10;

const PNW_PALETTE: LevelPalette = {
  grass: '#3b4e2b',
  forest: '#2c3c22',
  dirt: '#695138',
  mud: '#352315',
  deepMud: '#21150c',
  rock: '#666760',
  gravel: '#4f4a41',
  waterColor: '#344f52',
  mudWaterColor: '#382313',
  foliage1: '#243b24',
  foliage2: '#2f4c2a',
  foliage3: '#3b5d33',
  tuft1: '#4d6734',
  tuft2: '#657238',
  woodTint: '#ffffff',
};

const CANYON_PALETTE: LevelPalette = {
  grass: '#7e603f',
  forest: '#6b4730',
  dirt: '#9c5f3b',
  mud: '#5c2f1b',
  deepMud: '#3b1c10',
  rock: '#8a523c',
  gravel: '#7d624c',
  waterColor: '#48605e',
  mudWaterColor: '#5c311b',
  foliage1: '#596334',
  foliage2: '#6b753b',
  foliage3: '#7c8244',
  tuft1: '#8b7a42',
  tuft2: '#9a6e38',
  woodTint: '#d8b798',
};

const BOG_PALETTE: LevelPalette = {
  grass: '#364428',
  forest: '#222e1d',
  dirt: '#4b3f2b',
  mud: '#281e12',
  deepMud: '#181109',
  rock: '#52564f',
  gravel: '#3d3c33',
  waterColor: '#2d3f39',
  mudWaterColor: '#2b1e10',
  foliage1: '#1d3020',
  foliage2: '#273f27',
  foliage3: '#344d2e',
  tuft1: '#46542b',
  tuft2: '#5a6234',
  woodTint: '#a89680',
};

const ALPINE_PALETTE: LevelPalette = {
  grass: '#59644d',
  forest: '#455145',
  dirt: '#6c665c',
  mud: '#3b3329',
  deepMud: '#261f18',
  rock: '#7f8689',
  gravel: '#9ca4a8',
  waterColor: '#3c616e',
  mudWaterColor: '#3d3225',
  foliage1: '#2e4239',
  foliage2: '#3f574b',
  foliage3: '#687e73',
  tuft1: '#647056',
  tuft2: '#7d8a72',
  woodTint: '#c9c2b8',
};

const VOLCANIC_PALETTE: LevelPalette = {
  grass: '#454038',
  forest: '#2f2c29',
  dirt: '#574a3e',
  mud: '#2c221c',
  deepMud: '#1a1310',
  rock: '#474546',
  gravel: '#5c5856',
  waterColor: '#38464c',
  mudWaterColor: '#2d2018',
  foliage1: '#3c452d',
  foliage2: '#4c5434',
  foliage3: '#5e623d',
  tuft1: '#68603c',
  tuft2: '#55523b',
  woodTint: '#9a8c7e',
};

const TROPIC_PALETTE: LevelPalette = {
  grass: '#355c2b',
  forest: '#22421e',
  dirt: '#6d5034',
  mud: '#3b2513',
  deepMud: '#25160a',
  rock: '#5e6156',
  gravel: '#524b3d',
  waterColor: '#2c6260',
  mudWaterColor: '#422813',
  foliage1: '#1d4d21',
  foliage2: '#2b662b',
  foliage3: '#3f7f35',
  tuft1: '#497d31',
  tuft2: '#638f34',
  woodTint: '#c9a67d',
};

const AUTUMN_PALETTE: LevelPalette = {
  grass: '#6b6333',
  forest: '#574325',
  dirt: '#755336',
  mud: '#3b2615',
  deepMud: '#24160b',
  rock: '#68655e',
  gravel: '#5c5247',
  waterColor: '#3a5059',
  mudWaterColor: '#3d2514',
  foliage1: '#6e3a1e',
  foliage2: '#8c5422',
  foliage3: '#a87429',
  tuft1: '#856b2e',
  tuft2: '#7a4b24',
  woodTint: '#bfa182',
};

export const LEVELS: LevelDef[] = [
  {
    id: 0,
    code: '01',
    name: 'Alder Valley Run',
    region: 'Pacific Northwest',
    difficulty: 'Easy',
    description: 'Classic muddy trail through shallow washes, Alder Bog, a split-log bridge, and summit lookout.',
    seed: 42077,
    lighting: 'golden',
    fogDensity: 0.0074,
    parTimeSec: 108,
    treeDensity: 1.0,
    rockCount: 115,
    hillScale: 1.0,
    mudMultiplier: 1.0,
    controlPts: [
      [-10, 1.4, 200], [8, 1.0, 165], [38, 0.2, 130], [64, -0.4, 90],
      [34, 1.0, 50], [-14, 1.8, 22], [-58, 1.6, -12], [-74, 2.0, -52],
      [-36, 0.4, -86], [22, 0.2, -104], [70, 2.2, -128], [86, 5.0, -162],
      [42, 6.8, -184], [-14, 5.2, -190], [-62, 8.2, -198], [-98, 11.4, -206],
    ],
    mudZones: [[0.08, 0.28, 0.92], [0.68, 0.89, 1.0]],
    rockZone: [0.44, 0.56],
    bridgeS: [0.395],
    waterZones: [
      { s: 0.12, radiusX: 6.5, radiusZ: 7.5, isMudPit: true, carveDepth: 0.52 },
      { s: 0.22, radiusX: 11.2, radiusZ: 13.5, isMudPit: true, carveDepth: 0.88 },
      { s: 0.395, radiusX: 34, radiusZ: 6.5, isMudPit: false, carveDepth: 2.1, surfaceLift: -1.65 },
      { s: 0.59, radiusX: 16, radiusZ: 10, isMudPit: false, carveDepth: 0.65 },
      { s: 0.84, radiusX: 12.5, radiusZ: 8.5, isMudPit: true, carveDepth: 0.92 },
    ],
    checkpointNames: [
      'Shallow Wash', 'Alder Bog', 'Split-Log Bridge', 'Boulder Crawl',
      'Creek Crossing', 'Timber Switchbacks', 'The Sinkhole', 'Summit Lookout',
    ],
    palette: PNW_PALETTE,
  },
  {
    id: 1,
    code: '02',
    name: 'Red Clay Canyon',
    region: 'Utah Backcountry',
    difficulty: 'Easy',
    description: 'Sunbaked canyon bends with sticky red clay washes, sweeping climbs, and fast hard-pack flats.',
    seed: 19211,
    lighting: 'noon',
    fogDensity: 0.0052,
    parTimeSec: 105,
    treeDensity: 0.48,
    rockCount: 150,
    hillScale: 1.25,
    mudMultiplier: 0.85,
    // Dramatic wide eastern horseshoe canyon wrapping around a desert mesa
    controlPts: [
      [-150, 1.4, 175], [-92, 1.8, 180], [-20, 1.0, 176], [56, 0.5, 160],
      [126, 1.8, 126], [174, 2.8, 70], [186, 1.6, 4], [172, 0.4, -62],
      [128, 1.8, -118], [62, 3.6, -158], [-12, 5.4, -172], [-86, 7.0, -162],
      [-146, 8.8, -134], [-178, 10.6, -86], [-176, 12.2, -26], [-152, 13.8, 22],
    ],
    mudZones: [[0.14, 0.28, 0.82], [0.46, 0.58, 0.78]],
    rockZone: [0.64, 0.80],
    bridgeS: [0.34],
    waterZones: [
      { s: 0.20, radiusX: 10, radiusZ: 12, isMudPit: true, carveDepth: 0.65 },
      { s: 0.34, radiusX: 30, radiusZ: 6.2, isMudPit: false, carveDepth: 2.0, surfaceLift: -1.6 },
      { s: 0.52, radiusX: 14, radiusZ: 10, isMudPit: true, carveDepth: 0.72 },
    ],
    checkpointNames: [
      'Sandstone Entry', 'Clay Wash', 'Canyon Bridge', 'Dry Gulch',
      'Red Mud Flats', 'Mesa Steps', 'Slickrock Ridge', 'Rim Overlook',
    ],
    palette: CANYON_PALETTE,
  },
  {
    id: 2,
    code: '03',
    name: 'Misty Peat Bog',
    region: 'Olympic Wetlands',
    difficulty: 'Medium',
    description: 'Deep back-to-back peat sinkholes shrouded in morning mist. Low range and diff lock earn their keep.',
    seed: 78103,
    lighting: 'foggy',
    fogDensity: 0.0115,
    parTimeSec: 128,
    treeDensity: 1.15,
    rockCount: 85,
    hillScale: 0.7,
    mudMultiplier: 1.32,
    // Long flat-marsh figure-S straightaways through back-to-back deep bogs
    controlPts: [
      [-175, 1.0, 185], [-138, 0.2, 138], [-92, -0.5, 92], [-36, -0.4, 62],
      [34, -0.2, 78], [108, 0.2, 110], [166, -0.3, 86], [176, -0.6, 22],
      [126, -0.2, -32], [54, -0.5, -42], [-18, -0.3, -24], [-94, -0.5, -36],
      [-148, 0.2, -88], [-126, 0.6, -150], [-48, 1.8, -182], [44, 3.6, -190],
    ],
    mudZones: [[0.10, 0.36, 1.15], [0.42, 0.68, 1.1], [0.74, 0.91, 1.2]],
    rockZone: [0.35, 0.43],
    bridgeS: [0.69],
    waterZones: [
      { s: 0.16, radiusX: 11, radiusZ: 12, isMudPit: true, carveDepth: 0.92 },
      { s: 0.29, radiusX: 12, radiusZ: 11, isMudPit: true, carveDepth: 0.98 },
      { s: 0.49, radiusX: 15, radiusZ: 10, isMudPit: false, carveDepth: 0.75 },
      { s: 0.59, radiusX: 11.5, radiusZ: 11, isMudPit: true, carveDepth: 0.95 },
      { s: 0.69, radiusX: 30, radiusZ: 6.4, isMudPit: false, carveDepth: 2.0, surfaceLift: -1.6 },
      { s: 0.84, radiusX: 13.5, radiusZ: 10, isMudPit: true, carveDepth: 1.05 },
    ],
    checkpointNames: [
      'Mossy Gate', 'First Mire', 'Cedar Trench', 'Sunken Causeway',
      'Peat Basin', 'Marsh Crossing', 'Black Hole', 'Dry Knolls',
    ],
    palette: BOG_PALETTE,
  },
  {
    id: 3,
    code: '04',
    name: 'Cedar Creek Gorge',
    region: 'Cascade Foothills',
    difficulty: 'Medium',
    description: 'Twin split-log bridges over a rushing gorge with fast creek fords and winding forest switchbacks.',
    seed: 55391,
    lighting: 'overcast',
    fogDensity: 0.0086,
    parTimeSec: 120,
    treeDensity: 1.05,
    rockCount: 125,
    hillScale: 1.15,
    mudMultiplier: 1.05,
    // Fast diagonal gorge corridor sweeping southwest-to-northeast across twin spans
    controlPts: [
      [-182, 2.4, 184], [-148, 1.6, 144], [-108, 0.8, 110], [-72, 1.8, 68],
      [-46, 2.0, 24], [-18, 0.6, -14], [18, 0.4, -36], [58, 1.8, -42],
      [102, 1.2, -18], [142, 0.4, -38], [158, 2.0, -88], [134, 4.2, -138],
      [108, 5.8, -172], [146, 7.6, -190], [182, 9.6, -198], [198, 11.8, -206],
    ],
    mudZones: [[0.10, 0.22, 0.9], [0.46, 0.62, 1.0]],
    rockZone: [0.70, 0.84],
    bridgeS: [0.27, 0.65],
    waterZones: [
      { s: 0.14, radiusX: 11, radiusZ: 9, isMudPit: true, carveDepth: 0.72 },
      { s: 0.27, radiusX: 30, radiusZ: 6.2, isMudPit: false, carveDepth: 2.1, surfaceLift: -1.6 },
      { s: 0.44, radiusX: 17, radiusZ: 11, isMudPit: false, carveDepth: 0.82 },
      { s: 0.56, radiusX: 12, radiusZ: 10, isMudPit: true, carveDepth: 0.88 },
      { s: 0.65, radiusX: 30, radiusZ: 6.2, isMudPit: false, carveDepth: 2.1, surfaceLift: -1.6 },
    ],
    checkpointNames: [
      'Lower Camp', 'South Bridge', 'Rapid Ford', 'Gorge Bend',
      'Driftwood Pit', 'North Bridge', 'Granite Climb', 'Gorge Watch',
    ],
    palette: AUTUMN_PALETTE,
  },
  {
    id: 4,
    code: '05',
    name: 'Granite Switchbacks',
    region: 'Sierra Crest',
    difficulty: 'Medium',
    description: 'Steep alpine climb packed with axle-twisting boulder moguls, crisp rock ledges, and cool creek beds.',
    seed: 31847,
    lighting: 'overcast',
    fogDensity: 0.0068,
    parTimeSec: 126,
    treeDensity: 0.62,
    rockCount: 165,
    hillScale: 1.5,
    mudMultiplier: 0.78,
    // Massive wide alpine switchback staircase climbing to Granite Peak
    controlPts: [
      [-160, 1.5, 190], [-40, 2.8, 186], [110, 4.6, 178], [176, 6.0, 136],
      [112, 7.6, 98], [-48, 9.2, 92], [-170, 10.8, 66], [-126, 12.2, 18],
      [36, 13.8, 12], [164, 15.2, -20], [134, 16.8, -74], [-34, 18.2, -88],
      [-158, 19.6, -116], [-122, 21.2, -166], [28, 22.8, -182], [148, 24.4, -192],
    ],
    mudZones: [[0.20, 0.30, 0.85], [0.68, 0.78, 0.9]],
    rockZone: [0.36, 0.64],
    bridgeS: [0.85],
    waterZones: [
      { s: 0.25, radiusX: 11, radiusZ: 9, isMudPit: false, carveDepth: 0.62 },
      { s: 0.73, radiusX: 11, radiusZ: 9, isMudPit: true, carveDepth: 0.74 },
      { s: 0.85, radiusX: 28, radiusZ: 6.0, isMudPit: false, carveDepth: 2.1, surfaceLift: -1.6 },
    ],
    checkpointNames: [
      'Timberline', 'Meltwater Bend', 'Hairpin One', 'Boulder Garden',
      'Flex Alley', 'Snowline Shelf', 'High Crossing', 'Granite Peak',
    ],
    palette: ALPINE_PALETTE,
  },
  {
    id: 5,
    code: '06',
    name: 'Monsoon Basin',
    region: 'Coastal Rainforest',
    difficulty: 'Hard',
    description: 'Lush rainforest run flooded by storms. Deep wide water crossings and slick clay hills demand steady momentum.',
    seed: 90421,
    lighting: 'golden',
    fogDensity: 0.0082,
    parTimeSec: 132,
    treeDensity: 1.2,
    rockCount: 105,
    hillScale: 0.92,
    mudMultiplier: 1.38,
    // Sweeping coastal rainforest crescent encircling a vast central lagoon
    controlPts: [
      [154, 1.0, 178], [182, 0.2, 118], [190, -0.4, 48], [176, 0.4, -28],
      [138, -0.4, -96], [82, 0.2, -148], [10, -0.5, -176], [-66, -0.2, -172],
      [-136, 0.4, -142], [-178, -0.4, -84], [-184, 0.2, -14], [-164, -0.3, 54],
      [-118, 1.4, 108], [-58, 3.0, 128], [-6, 4.6, 96], [34, 6.6, 48],
    ],
    mudZones: [[0.08, 0.26, 1.18], [0.34, 0.58, 1.22], [0.66, 0.86, 1.25]],
    rockZone: [0.27, 0.34],
    bridgeS: [0.61],
    waterZones: [
      { s: 0.14, radiusX: 14, radiusZ: 12, isMudPit: true, carveDepth: 0.94 },
      { s: 0.23, radiusX: 16, radiusZ: 10, isMudPit: false, carveDepth: 0.86 },
      { s: 0.41, radiusX: 14, radiusZ: 12, isMudPit: true, carveDepth: 1.02 },
      { s: 0.52, radiusX: 18, radiusZ: 11, isMudPit: false, carveDepth: 0.88 },
      { s: 0.61, radiusX: 32, radiusZ: 6.4, isMudPit: false, carveDepth: 2.1, surfaceLift: -1.6 },
      { s: 0.77, radiusX: 14, radiusZ: 11, isMudPit: true, carveDepth: 1.04 },
    ],
    checkpointNames: [
      'Fern Entry', 'Flooded Flats', 'Canopy Ford', 'Rain Trench',
      'Lagoon Crossing', 'Timber Span', 'Silt Sinkhole', 'Canopy Ridge',
    ],
    palette: TROPIC_PALETTE,
  },
  {
    id: 6,
    code: '07',
    name: 'Dusk River Gorge',
    region: 'Columbia Basin',
    difficulty: 'Hard',
    description: 'Blue-hour expedition through deep river bends where headlights slice over glossy mud ruts.',
    seed: 64119,
    lighting: 'dusk',
    fogDensity: 0.009,
    parTimeSec: 130,
    treeDensity: 0.95,
    rockCount: 132,
    hillScale: 1.2,
    mudMultiplier: 1.22,
    // Long fast river sprint straight north before cutting hard west across dusk spans
    controlPts: [
      [148, 1.8, 192], [142, 0.8, 140], [156, 0.2, 86], [134, 1.4, 34],
      [154, 0.6, -18], [148, -0.1, -72], [122, 0.4, -126], [76, 1.2, -162],
      [22, 2.2, -170], [-36, 0.6, -152], [-92, 0.2, -164], [-142, 1.8, -136],
      [-172, 3.6, -86], [-164, 5.2, -26], [-144, 7.0, 28], [-120, 9.2, 76],
    ],
    mudZones: [[0.14, 0.30, 1.12], [0.50, 0.66, 1.15], [0.76, 0.88, 1.1]],
    rockZone: [0.33, 0.45],
    bridgeS: [0.46, 0.72],
    waterZones: [
      { s: 0.18, radiusX: 14, radiusZ: 10, isMudPit: true, carveDepth: 0.95 },
      { s: 0.46, radiusX: 30, radiusZ: 6.2, isMudPit: false, carveDepth: 2.1, surfaceLift: -1.6 },
      { s: 0.58, radiusX: 18, radiusZ: 11, isMudPit: false, carveDepth: 0.88 },
      { s: 0.72, radiusX: 30, radiusZ: 6.2, isMudPit: false, carveDepth: 2.1, surfaceLift: -1.6 },
      { s: 0.82, radiusX: 13, radiusZ: 9, isMudPit: true, carveDepth: 0.96 },
    ],
    checkpointNames: [
      'Twilight Camp', 'River Bend', 'Shadow Rocks', 'West Span',
      'Deep Crossing', 'East Span', 'Night Bog', 'Beacon Tower',
    ],
    palette: PNW_PALETTE,
  },
  {
    id: 7,
    code: '08',
    name: 'Basalt Ridge Trail',
    region: 'Volcanic Badlands',
    difficulty: 'Hard',
    description: 'Jagged dark basalt shelves interleaved with ash mud basins. Punishes open diffs and low clearance.',
    seed: 88273,
    lighting: 'dusk',
    fogDensity: 0.0088,
    parTimeSec: 138,
    treeDensity: 0.38,
    rockCount: 170,
    hillScale: 1.55,
    mudMultiplier: 1.15,
    // Volcanic caldera spiral climbing steadily up the rim of an ash crater
    controlPts: [
      [0, 2.0, 198], [-82, 3.2, 180], [-146, 4.6, 128], [-178, 5.8, 54],
      [-172, 7.2, -28], [-132, 8.6, -104], [-64, 10.0, -158], [22, 11.4, -180],
      [104, 12.6, -162], [162, 14.0, -108], [180, 15.2, -32], [156, 16.4, 48],
      [102, 17.6, 102], [28, 18.8, 116], [-36, 20.0, 82], [-58, 21.4, 24],
    ],
    mudZones: [[0.18, 0.32, 1.1], [0.56, 0.68, 1.15], [0.80, 0.90, 1.05]],
    rockZone: [0.34, 0.55],
    bridgeS: [0.74],
    waterZones: [
      { s: 0.24, radiusX: 11, radiusZ: 10, isMudPit: true, carveDepth: 0.92 },
      { s: 0.62, radiusX: 12, radiusZ: 10, isMudPit: true, carveDepth: 0.96 },
      { s: 0.74, radiusX: 30, radiusZ: 6.2, isMudPit: false, carveDepth: 2.2, surfaceLift: -1.65 },
      { s: 0.85, radiusX: 11.5, radiusZ: 9, isMudPit: true, carveDepth: 0.88 },
    ],
    checkpointNames: [
      'Cinder Pad', 'Ash Basin', 'Obsidian Climb', 'Lava Shelf',
      'Soot Mire', 'Fissure Bridge', 'Basalt Pit', 'Crater Lookout',
    ],
    palette: VOLCANIC_PALETTE,
  },
  {
    id: 8,
    code: '09',
    name: 'Deadman Switchbacks',
    region: 'Ozark Highlands',
    difficulty: 'Extreme',
    description: 'Steep clay switchbacks punctuated by bottomless mud holes and off-camber boulder shelves.',
    seed: 22961,
    lighting: 'foggy',
    fogDensity: 0.0102,
    parTimeSec: 148,
    treeDensity: 1.08,
    rockCount: 150,
    hillScale: 1.6,
    mudMultiplier: 1.42,
    // Relentless tight Ozark back-and-forth hairpin climb through deep clay holes
    controlPts: [
      [-172, 1.6, 192], [-102, 2.6, 162], [-148, 3.6, 118], [-64, 4.6, 90],
      [-136, 5.8, 42], [-34, 6.8, 14], [-110, 8.2, -32], [-6, 9.4, -60],
      [88, 10.6, -34], [48, 12.0, -90], [148, 13.4, -116], [88, 14.8, -162],
      [172, 16.2, -186], [108, 17.6, -200], [34, 19.0, -188], [-42, 20.6, -204],
    ],
    mudZones: [[0.10, 0.28, 1.32], [0.36, 0.52, 1.28], [0.64, 0.88, 1.38]],
    rockZone: [0.52, 0.64],
    bridgeS: [0.32, 0.91],
    waterZones: [
      { s: 0.16, radiusX: 12, radiusZ: 11, isMudPit: true, carveDepth: 1.05 },
      { s: 0.32, radiusX: 30, radiusZ: 6.2, isMudPit: false, carveDepth: 2.2, surfaceLift: -1.6 },
      { s: 0.44, radiusX: 12.5, radiusZ: 11, isMudPit: true, carveDepth: 1.08 },
      { s: 0.70, radiusX: 14, radiusZ: 10, isMudPit: true, carveDepth: 1.12 },
      { s: 0.82, radiusX: 13.5, radiusZ: 10, isMudPit: true, carveDepth: 1.08 },
      { s: 0.91, radiusX: 30, radiusZ: 6.2, isMudPit: false, carveDepth: 2.2, surfaceLift: -1.6 },
    ],
    checkpointNames: [
      'Mudhead Gate', 'Clay Trap', 'Lower Span', 'Widowmaker Pit',
      'Flex Chute', 'Double Trench', 'Hellhole Bend', 'High Ridge',
    ],
    palette: AUTUMN_PALETTE,
  },
  {
    id: 9,
    code: '10',
    name: 'Backseat Gauntlet',
    region: 'Apex Reserve',
    difficulty: 'Extreme',
    description: 'The ultimate test: massive elevation swing, deepest mud pits, roaring creek ford, dual bridges, and boulder wall.',
    seed: 99991,
    lighting: 'golden',
    fogDensity: 0.0076,
    parTimeSec: 165,
    treeDensity: 1.05,
    rockCount: 165,
    hillScale: 1.65,
    mudMultiplier: 1.48,
    // Massive full-map corner-to-corner expedition spanning the entire 540m terrain!
    controlPts: [
      [-188, 1.5, 194], [-118, 0.8, 178], [-32, -0.3, 186], [62, 1.8, 172],
      [152, 0.4, 146], [188, 2.2, 78], [156, 4.4, 14], [78, 2.8, 32],
      [-4, 5.2, 8], [-92, 2.4, 34], [-164, 4.8, -16], [-180, 3.6, -92],
      [-136, 7.6, -156], [-48, 10.4, -174], [56, 14.2, -168], [158, 18.2, -192],
    ],
    mudZones: [[0.09, 0.30, 1.35], [0.40, 0.56, 1.32], [0.66, 0.90, 1.45]],
    rockZone: [0.30, 0.42],
    bridgeS: [0.22, 0.62, 0.92],
    waterZones: [
      { s: 0.14, radiusX: 13.5, radiusZ: 12, isMudPit: true, carveDepth: 1.12 },
      { s: 0.22, radiusX: 30, radiusZ: 6.2, isMudPit: false, carveDepth: 2.2, surfaceLift: -1.65 },
      { s: 0.47, radiusX: 16, radiusZ: 11, isMudPit: false, carveDepth: 0.92 },
      { s: 0.54, radiusX: 12.5, radiusZ: 11, isMudPit: true, carveDepth: 1.1 },
      { s: 0.62, radiusX: 30, radiusZ: 6.2, isMudPit: false, carveDepth: 2.2, surfaceLift: -1.65 },
      { s: 0.74, radiusX: 14, radiusZ: 11, isMudPit: true, carveDepth: 1.18 },
      { s: 0.85, radiusX: 14, radiusZ: 10, isMudPit: true, carveDepth: 1.15 },
      { s: 0.92, radiusX: 30, radiusZ: 6.2, isMudPit: false, carveDepth: 2.2, surfaceLift: -1.65 },
    ],
    checkpointNames: [
      'Entry Bog', 'Canyon Span', 'Boulder Wall', 'Whitewater Ford',
      'Gorge Bridge', 'Grand Sinkhole', 'Final Trench', 'Apex Summit',
    ],
    palette: PNW_PALETTE,
  },
  {
    id: FREE_ROAM_LEVEL_ID,
    code: 'FR',
    name: 'All-Biomes Free Roam',
    region: 'Grand Backcountry',
    difficulty: 'Medium',
    description: 'Massive 1.1 km open world uniting all 10 trail biomes around a central hub with connecting ring roads, mud bogs, bridges, and fast travel.',
    seed: 777001,
    lighting: 'golden',
    fogDensity: 0.0036,
    parTimeSec: 0,
    treeDensity: 1.0,
    rockCount: 240,
    hillScale: 1.0,
    mudMultiplier: 1.12,
    isFreeRoam: true,
    worldSize: 1120,
    // Hub-centered reference spline (actual 10 sub-trails + ring road are built dynamically in OffroadTerrain)
    controlPts: [
      [0, 1.4, 24], [0, 1.2, -16], [0, 1.2, -68], [0, 1.2, -128],
      [0, 1.3, -185], [0, 1.4, -225],
    ],
    mudZones: [],
    rockZone: [0.95, 0.99],
    bridgeS: [],
    waterZones: [],
    checkpointNames: ['Central Hub'],
    palette: PNW_PALETTE,
  },
];

export const CLASSIC_LEVELS: LevelDef[] = LEVELS.filter((l) => !l.isFreeRoam);

export function getLevelById(id: number): LevelDef {
  return LEVELS.find((l) => l.id === id) ?? LEVELS[0];
}
